import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { address, call, expectError, login, ok, openDb, uid } from './helpers.mjs'

const db = openDb()
// The limits are tested on their own; in the other tests they would only get in the way
beforeEach(() => db.exec('delete from login_codes'))
after(() => db.close())

test('login: the cookie is safe and the database has no plain code or token', async () => {
  const u = await login(address('cookie'))
  assert.match(u.setCookie, /HttpOnly/)
  assert.match(u.setCookie, /SameSite=Lax/)
  const all = JSON.stringify([db.prepare('select * from login_codes').all(), db.prepare('select * from sessions').all()])
  assert.ok(!all.includes(u.cookie.split('=')[1]))
  assert.ok(!db.prepare('select code_hash c from login_codes').all().some((r) => r.c.includes(u.code)))
})

test('login: a code works once, and not after five wrong tries', async () => {
  const email = address('tries')
  const wrongFor = (code) => (code === '000000' ? '111111' : '000000')
  const used = await login(email)
  await expectError(call(null, 'POST', '/login/verify', { email, request: used.request, code: used.code }), 400, 'WRONG_CODE')

  const { request, devCode } = await ok(null, 'POST', '/login/start', { email })
  for (let i = 0; i < 5; i++) await expectError(call(null, 'POST', '/login/verify', { email, request, code: wrongFor(devCode) }), 400, 'WRONG_CODE')
  await expectError(call(null, 'POST', '/login/verify', { email, request, code: devCode }), 400, 'WRONG_CODE')
})

test('login: many guesses at once still get only five tries', async () => {
  const email = address('parallel')
  const { request, devCode } = await ok(null, 'POST', '/login/start', { email })
  const wrong = devCode === '000000' ? '111111' : '000000'
  await Promise.all(Array.from({ length: 15 }, () => call(null, 'POST', '/login/verify', { email, request, code: wrong })))
  assert.equal(db.prepare('select attempts a from login_codes').get().a, 5)
  await expectError(call(null, 'POST', '/login/verify', { email, request, code: devCode }), 400, 'WRONG_CODE')
})

test('login: the same right code sent twice at once gives one login', async () => {
  const email = address('double')
  const { request, devCode } = await ok(null, 'POST', '/login/start', { email })
  const r = await Promise.all([1, 2, 3].map(() => call(null, 'POST', '/login/verify', { email, request, code: devCode })))
  assert.equal(r.filter((x) => x.status === 200).length, 1)
  assert.equal(db.prepare('select count(*) n from sessions where email = ?').get(email).n, 1)
})

test('login: an old code fails', async () => {
  const email = address('old')
  const { request, devCode } = await ok(null, 'POST', '/login/start', { email })
  db.prepare('update login_codes set expires_at = ?').run(new Date(Date.now() - 60_000).toISOString())
  await expectError(call(null, 'POST', '/login/verify', { email, request, code: devCode }), 400, 'WRONG_CODE')
})

test('login: a stranger who knows the address cannot spoil the code, or use it', async () => {
  const email = address('victim')
  const mine = await ok(null, 'POST', '/login/start', { email })
  const theirs = await ok(null, 'POST', '/login/start', { email }) // does not cancel mine
  const wrong = (c) => (c === '000000' ? '111111' : '000000')
  for (let i = 0; i < 6; i++) await expectError(call(null, 'POST', '/login/verify', { email, request: theirs.request, code: wrong(theirs.devCode) }), 400)
  for (const request of [undefined, '', 5, 'x'.repeat(43), 'x'.repeat(5000)]) await expectError(call(null, 'POST', '/login/verify', { email, request, code: mine.devCode }), 400, 'WRONG_CODE')
  await ok(null, 'POST', '/login/verify', { email, request: mine.request, code: mine.devCode })
})

test('login: a request for one address does not log in another', async () => {
  const a = address('x'), b = address('y')
  const { request, devCode } = await ok(null, 'POST', '/login/start', { email: a })
  await ok(null, 'POST', '/login/start', { email: b })
  await expectError(call(null, 'POST', '/login/verify', { email: b, request, code: devCode }), 400, 'WRONG_CODE')
  assert.ok(!JSON.stringify(db.prepare('select * from login_codes').all()).includes('@')) // no addresses are kept
})

test('login: limits per address, per network and in total, also when asked all at once', async () => {
  const email = address('limit')
  const r = await Promise.all(Array.from({ length: 9 }, () => call(null, 'POST', '/login/start', { email })))
  assert.equal(r.filter((x) => x.status === 200).length, 5)
  await expectError(call(null, 'POST', '/login/start', { email: ` ${email.toUpperCase()} ` }), 429, 'TOO_MANY')
  // 10 a day for one address
  const earlier = () => db.prepare('update login_codes set created_at = ?').run(new Date(Date.now() - 2 * 3_600_000).toISOString())
  earlier()
  for (let i = 0; i < 5; i++) await login(email) // a successful login does not reset the count
  earlier()
  await expectError(call(null, 'POST', '/login/start', { email }), 429, 'TOO_MANY')
  // 20 an hour from one network
  db.exec('delete from login_codes')
  for (let i = 0; i < 20; i++) await ok(null, 'POST', '/login/start', { email: address('net') })
  await expectError(call(null, 'POST', '/login/start', { email: address('net') }), 429, 'TOO_MANY')
  // 40 a day in total
  db.exec("update login_codes set ip = 'x' || id")
  const add = db.prepare("insert into login_codes (address_hash, request_hash, code_hash, ip, created_at, expires_at) values (?1, ?1, 'x', ?1, ?2, ?2)")
  for (let i = 0; i < 20; i++) add.run(`y${i}`, new Date().toISOString())
  await expectError(call(null, 'POST', '/login/start', { email: address('day') }), 429, 'TOO_MANY')
})

test('login: making and deleting families does not reset the email limit', async () => {
  const email = address('loop')
  for (let i = 0; i < 5; i++) {
    const u = await login(email)
    await ok(u, 'POST', '/household', { name: 'X', myName: 'X', personId: uid() })
    await ok(u, 'DELETE', '/household')
  }
  await expectError(call(null, 'POST', '/login/start', { email }), 429, 'TOO_MANY')
})

test('login: bad addresses are refused', async () => {
  for (const email of ['', 'x', 'a@b', 'a b@example.com', 'a@example.com,b@example.com', 'a@example.com\nBcc: b@example.com', 5, null])
    await expectError(call(null, 'POST', '/login/start', { email }), 400, 'INVALID_EMAIL')
})

test('log out: the old cookie is dead', async () => {
  const u = await login(address('out'))
  await ok(u, 'POST', '/logout')
  await expectError(call(u, 'GET', '/me'), 401, 'NOT_LOGGED_IN')
})

test('sessions are extended by use', async () => {
  const u = await login(address('renew'))
  db.prepare('update sessions set expires_at = ? where email = ?').run(new Date(Date.now() + 20 * 86_400_000).toISOString(), u.email)
  assert.match((await call(u, 'GET', '/me')).setCookie ?? '', /Max-Age=15552000/)
  assert.ok(Date.parse(db.prepare('select expires_at e from sessions where email = ?').get(u.email).e) > Date.now() + 170 * 86_400_000)
})
