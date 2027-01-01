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
