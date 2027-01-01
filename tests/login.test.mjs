import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { address, call, expectError, login, ok, openDb } from './helpers.mjs'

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
  await expectError(call(null, 'POST', '/login/verify', { email, code: used.code }), 400, 'WRONG_CODE')

  const { devCode } = await ok(null, 'POST', '/login/start', { email })
  for (let i = 0; i < 5; i++) await expectError(call(null, 'POST', '/login/verify', { email, code: wrongFor(devCode) }), 400, 'WRONG_CODE')
  await expectError(call(null, 'POST', '/login/verify', { email, code: devCode }), 400, 'WRONG_CODE')
})

test('login: many guesses at once still get only five tries', async () => {
  const email = address('parallel')
  const { devCode } = await ok(null, 'POST', '/login/start', { email })
  const wrong = devCode === '000000' ? '111111' : '000000'
  await Promise.all(Array.from({ length: 15 }, () => call(null, 'POST', '/login/verify', { email, code: wrong })))
  assert.equal(db.prepare('select attempts a from login_codes where email = ?').get(email).a, 5)
  await expectError(call(null, 'POST', '/login/verify', { email, code: devCode }), 400, 'WRONG_CODE')
})

test('login: the same right code sent twice at once gives one login', async () => {
  const email = address('double')
  const { devCode } = await ok(null, 'POST', '/login/start', { email })
  const r = await Promise.all([1, 2, 3].map(() => call(null, 'POST', '/login/verify', { email, code: devCode })))
  assert.equal(r.filter((x) => x.status === 200).length, 1)
  assert.equal(db.prepare('select count(*) n from sessions where email = ?').get(email).n, 1)
})

test('login: an old code fails, and a new code kills the one before', async () => {
  const email = address('old')
  const first = (await ok(null, 'POST', '/login/start', { email })).devCode
  let second = (await ok(null, 'POST', '/login/start', { email })).devCode
  if (first !== second) await expectError(call(null, 'POST', '/login/verify', { email, code: first }), 400, 'WRONG_CODE')
  db.prepare('update login_codes set expires_at = ? where email = ?').run(new Date(Date.now() - 60_000).toISOString(), email)
  await expectError(call(null, 'POST', '/login/verify', { email, code: second }), 400, 'WRONG_CODE')
})

test('login: a code for one address does not work for another', async () => {
  const a = address('x'), b = address('y')
  const { devCode } = await ok(null, 'POST', '/login/start', { email: a })
  await ok(null, 'POST', '/login/start', { email: b })
  const own = db.prepare('select code_hash c from login_codes where email = ?')
  assert.notEqual(own.get(a).c, own.get(b).c)
  const r = await call(null, 'POST', '/login/verify', { email: b, code: devCode })
  assert.ok(r.status === 400)
})

test('login: limits per address, per network and in total, also when asked all at once', async () => {
  const email = address('limit')
  const r = await Promise.all(Array.from({ length: 9 }, () => call(null, 'POST', '/login/start', { email })))
  assert.equal(r.filter((x) => x.status === 200).length, 5)
  await expectError(call(null, 'POST', '/login/start', { email: ` ${email.toUpperCase()} ` }), 429, 'TOO_MANY')
  // A successful login must not reset the count
  db.exec('delete from login_codes')
  for (let i = 0; i < 5; i++) await login(email)
  await expectError(call(null, 'POST', '/login/start', { email }), 429, 'TOO_MANY')
  // 20 an hour from one network
  db.exec('delete from login_codes')
  for (let i = 0; i < 20; i++) await ok(null, 'POST', '/login/start', { email: address('net') })
  await expectError(call(null, 'POST', '/login/start', { email: address('net') }), 429, 'TOO_MANY')
  // 40 a day in total
  db.exec("update login_codes set ip = 'x' || id")
  const add = db.prepare("insert into login_codes (email, code_hash, ip, created_at, expires_at) values (?, 'x', ?, ?, ?)")
  const t = new Date().toISOString()
  for (let i = 0; i < 20; i++) add.run(`${i}@example.com`, `y${i}`, t, t)
  await expectError(call(null, 'POST', '/login/start', { email: address('day') }), 429, 'TOO_MANY')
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
