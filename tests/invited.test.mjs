// The live site's setting: only people on the owner's list may start a family
import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { address, call, expectError, login, ok, openDb, uid } from './helpers.mjs'

// The same list as in scripts/test-api.mjs
const OWNER = 'owner@example.com'
const db = openDb()
beforeEach(() => db.exec('delete from login_codes'))
after(() => db.close())
const codes = () => db.prepare('select count(*) n from login_codes').get().n

test('a stranger gets the same answer, but no code is made or sent', async () => {
  const email = address('stranger')
  for (const invite of [undefined, '', 5, 'x', 'x'.repeat(5000)]) {
    const r = await ok(null, 'POST', '/login/start', { email, invite })
    assert.deepEqual([Object.keys(r), r.request.length, codes()], [['request'], 43, 0])
    await expectError(call(null, 'POST', '/login/verify', { email, request: r.request, code: '000000' }), 400, 'WRONG_CODE')
  }
})
test('the owner starts a family, and a partner gets in with the link only', async () => {
  const owner = await login(OWNER)
  const personId = uid()
  await ok(owner, 'POST', '/household', { name: 'F', myName: 'Adult A', personId })
  await ok(owner, 'POST', '/invite')
  const { code } = (await ok(owner, 'GET', '/me')).household.invite
  const email = address('partner')
  await ok(null, 'POST', '/login/start', { email })
  assert.equal(codes(), 1) // only the owner's own
  const partner = await login(email, code)
  // The link lets them join, not start a family of their own
  await expectError(call(partner, 'POST', '/household', { name: 'G', myName: 'B', personId: uid() }), 403, 'NOT_INVITED')
  const { me } = await ok(partner, 'POST', `/invite/${code}/join`, { name: 'Adult B' })
  await ok(owner, 'DELETE', '/invite')
  await login(email) // a member needs no link

  // Taken out again: the old login, the address and every link they knew are dead
  await ok(owner, 'POST', '/invite')
  const seen = (await ok(partner, 'GET', '/me')).household.invite.code
  await ok(owner, 'DELETE', `/members/${me}`)
  await expectError(call(partner, 'GET', '/me'), 401)
  assert.equal((await ok(owner, 'GET', '/me')).household.invite, null)
  const before = codes()
  await ok(null, 'POST', '/login/start', { email, invite: seen })
  assert.equal(codes(), before)
})

const ownerWithFamily = async () => {
  const o = await login(OWNER)
  if (!(await ok(o, 'GET', '/me')).household) await ok(o, 'POST', '/household', { name: 'F', myName: 'Adult A', personId: uid() })
  return o
}
const start = (u, invite) => call(u, 'POST', '/household', { name: 'G', myName: 'Friend', personId: uid(), invite })

test('friend link: a friend starts a separate family, once', async () => {
  const owner = await ownerWithFamily()
  assert.equal((await ok(owner, 'GET', '/me')).mayInviteFriends, true)
  const { code } = await ok(owner, 'POST', '/friend-invites')
  assert.match(code, /^[a-zA-Z0-9]{24}$/)
  assert.ok(!JSON.stringify(db.prepare('select * from friend_invites').all()).includes(code))
  await ok(null, 'GET', `/friend/${code}`)

  // Two people with the same link: both can log in, one family is made
  const [x, y] = [await login(address('x'), code), await login(address('y'), code)]
  const r = await Promise.all([start(x, code), start(y, code)])
  assert.deepEqual(r.map((z) => z.status).sort(), [200, 403])
  const friend = r[0].status === 200 ? x : y
  const me = await ok(friend, 'GET', '/me')
  const mine = await ok(owner, 'GET', '/me')
  assert.notEqual(me.household.id, mine.household.id)
  assert.deepEqual(me.people.map((p) => p.name), ['Friend'])
  assert.ok(!mine.people.some((p) => p.name === 'Friend'), JSON.stringify(mine.people))
  await expectError(call(null, 'GET', `/friend/${code}`), 404, 'FRIEND_LINK_GONE')

  // The friend can log in again without a link and invite a partner, but not more friends
  await login(friend.email)
  await ok(friend, 'POST', '/invite')
  assert.equal(me.mayInviteFriends, false)
  await expectError(call(friend, 'POST', '/friend-invites'), 403, 'MAY_NOT_INVITE')
})
test('friend link: not a way into the owner’s family, and a family link not a way to start one', async () => {
  const owner = await ownerWithFamily()
  const { code } = await ok(owner, 'POST', '/friend-invites')
  const u = await login(address('u'), code)
  await expectError(call(u, 'GET', `/invite/${code}`), 404, 'INVITE_UNKNOWN')
  await expectError(call(u, 'POST', `/invite/${code}/join`, { name: 'U' }), 404, 'INVITE_UNKNOWN')
  await ok(owner, 'POST', '/invite')
  const family = (await ok(owner, 'GET', '/me')).household.invite.code
  for (const wrong of [family, undefined, '', 5, 'x'.repeat(500)]) await expectError(start(u, wrong), 403, 'NOT_INVITED')
  assert.equal((await start(u, code)).status, 200)
})
test('friend link: old and stopped ones are dead, and at most 20 wait', async () => {
  const owner = await ownerWithFamily()
  await ok(owner, 'DELETE', '/friend-invites')
  const links = []
  for (let i = 0; i < 20; i++) links.push((await ok(owner, 'POST', '/friend-invites')).code)
  await expectError(call(owner, 'POST', '/friend-invites'), 409, 'TOO_MANY_LINKS')
  const u = await login(address('late'), links[0])
  db.exec("update friend_invites set expires_at = '2020-01-01T00:00:00.000Z'")
  await expectError(start(u, links[0]), 403, 'NOT_INVITED')
  await expectError(call(null, 'GET', `/friend/${links[0]}`), 404)
  const { code } = await ok(owner, 'POST', '/friend-invites') // old ones do not count
  assert.deepEqual(await ok(owner, 'GET', '/friend-invites'), { unused: 1 })
  await ok(owner, 'DELETE', '/friend-invites')
  await expectError(start(u, code), 403, 'NOT_INVITED')
})
