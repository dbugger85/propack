import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { ROUTES } from '../functions/_lib/routes.ts'
import { address, call, expectError, insert, item, login, makeFamily, makeTrip, ok, openDb, patch, settings, trip, uid, BASE } from './helpers.mjs'

const db = openDb()
let A, B, tripA
const snapshot = (fam) => {
  const hid = db.prepare('select household_id h from people where id = ?').get(fam.me).h
  return JSON.stringify([
    db.prepare('select * from households where id = ?').all(hid),
    db.prepare('select * from people where household_id = ? order by id').all(hid),
    db.prepare('select * from trips where household_id = ? order by id').all(hid),
    db.prepare('select * from items where trip_id in (select id from trips where household_id = ?) order by id').all(hid),
  ])
}
// The limits are tested on their own; here they would only get in the way
beforeEach(() => db.exec('delete from login_codes'))
before(async () => {
  db.exec('delete from login_codes')
  A = await makeFamily('a')
  db.exec('delete from login_codes')
  B = await makeFamily('b')
  tripA = await makeTrip(A, [item(), item({ person_id: A.people[2], name: 'Ski helmet', item_key: 'ski-helmet', qty: 1, rule_qty: 1 })])
})
after(() => db.close())

const fill = (path) => path.replace(':id', uid())

test('not logged in: every route except login answers 401', async () => {
  const expired = await login(address('old'))
  db.prepare("update sessions set expires_at = '2020-01-01T00:00:00.000Z' where email = ?").run(expired.email)
  for (const user of [null, { cookie: 'propack=made-up' }, { cookie: 'propack=' }, expired])
    for (const r of ROUTES.filter((r) => r.access !== 'open')) await expectError(call(user, r.method, fill(r.path)), 401, 'NOT_LOGGED_IN')
  assert.deepEqual(ROUTES.filter((r) => r.access === 'open').map((r) => r.path), ['/login/start', '/login/verify'])
})

test('logged in without a family: 403 on family routes', async () => {
  const u = await login(address('alone'))
  for (const r of ROUTES.filter((r) => r.access === 'family')) await expectError(call(u, r.method, fill(r.path)), 403, 'NO_FAMILY')
  assert.deepEqual(await ok(u, 'GET', '/me'), { email: u.email, household: null })
})

// ---------- another family

/** One case per route. Each gets B trying it on A's data */
const otherFamily = {
  'POST /login/start': null, // no family data
  'POST /login/verify': null,
  'POST /logout': null, // own login only
  'GET /me': async () => assert.ok(!(await ok(B, 'GET', '/me')).people.some((p) => A.people.includes(p.id))),
  'POST /household': async () => {
    await expectError(call(B, 'POST', '/household', { name: 'X', myName: 'X', personId: A.people[0] }), 409, 'ALREADY_IN_FAMILY')
    const c = await login(address('c'))
    await expectError(call(c, 'POST', '/household', { name: 'X', myName: 'X', personId: A.people[2] }), 409)
  },
  'PATCH /household': async () => void (await ok(B, 'PATCH', '/household', { name: 'Renamed' })),
  'DELETE /household': async () => {
    const c = await makeFamily('c')
    await ok(c, 'DELETE', '/household')
  },
  'POST /people': () => expectError(call(B, 'POST', '/people', { id: A.people[2], name: 'Stolen', age_group: 'child' }), 400),
  'PATCH /people/:id': () => expectError(call(B, 'PATCH', `/people/${A.people[2]}`, { name: 'Changed' }), 404),
  'DELETE /people/:id': () => expectError(call(B, 'DELETE', `/people/${A.people[2]}`), 404),
  'POST /prefs': async () => {
    const p = { key: 'socks', pref: 'never', name: 'Socks', category: 'clothes' }
    await expectError(call(B, 'POST', '/prefs', { ...p, personId: A.people[2] }), 400)
    await ok(B, 'POST', '/prefs', { ...p, personId: null })
  },
  'GET /history': async () => {
    await makeTrip(A, [item({ packed: 1 })], { start_date: '2026-02-01', end_date: '2026-02-03' }).then((t) => ok(B, 'GET', '/history').then(async (r) => {
      assert.deepEqual(r.trips, [])
      await ok(A, 'DELETE', `/trips/${t.id}`)
    }))
  },
  'GET /trips': async () => assert.deepEqual((await ok(B, 'GET', '/trips')).trips, []),
  'POST /trips': async () => {
    await expectError(call(B, 'POST', '/trips', { trip: trip(B, { people: [A.people[0]] }), items: [] }), 400)
    await expectError(call(B, 'POST', '/trips', { trip: trip(B), items: [item({ person_id: A.people[0] })] }), 400)
    await expectError(call(B, 'POST', '/trips', { trip: trip(B, { id: tripA.id }), items: [item()] }), 409)
    await expectError(call(B, 'POST', '/trips', { trip: trip(B), items: [item({ id: tripA.items[0].id })] }), 409)
    assert.deepEqual((await ok(B, 'GET', '/trips')).trips, []) // nothing half-made
  },
  'GET /trips/:id': async () => {
    for (const q of ['', '?rev=0', '?rev=99']) await expectError(call(B, 'GET', `/trips/${tripA.id}${q}`), 404)
  },
  'PATCH /trips/:id': () => expectError(call(B, 'PATCH', `/trips/${tripA.id}`, { name: 'Changed' }), 404),
  'DELETE /trips/:id': () => expectError(call(B, 'DELETE', `/trips/${tripA.id}`), 404),
  'POST /trips/:id/ops': async () => {
    await expectError(call(B, 'POST', `/trips/${tripA.id}/ops`, { ops: [patch(tripA.items[0].id, { packed: 1 })] }), 404)
    const own = await makeTrip(B)
    const ops = [
      patch(tripA.items[0].id, { packed: 1 }), // A's item through B's own trip
      insert(item({ id: tripA.items[0].id })), // taking over A's item id
      patch(own.items[0].id, { person_id: A.people[0] }),
      patch(own.items[0].id, { packer_id: A.people[0] }),
      insert(item({ person_id: A.people[0] })),
    ]
    const r = await ok(B, 'POST', `/trips/${own.id}/ops`, { ops })
    assert.deepEqual(r.items, [])
    assert.deepEqual(r.missing.sort(), [ops[0].opId, ops[1].opId].sort())
    assert.deepEqual(r.rejected.sort(), [ops[2].opId, ops[3].opId, ops[4].opId].sort())
    await ok(B, 'DELETE', `/trips/${own.id}`)
  },
}
test('another family: every route has a case, and none of them touches family A', async (t) => {
  assert.deepEqual(Object.keys(otherFamily).sort(), ROUTES.map((r) => `${r.method} ${r.path}`).sort())
  for (const [name, run] of Object.entries(otherFamily)) {
    if (!run) continue
    await t.test(name, async () => {
      db.exec('delete from login_codes')
      const was = snapshot(A)
      await run()
      assert.equal(snapshot(A), was)
    })
  }
})

test('other sites and forms cannot post', async () => {
  const body = { name: 'X' }
  await expectError(call(A, 'PATCH', '/household', body, { headers: { Origin: 'https://evil.example' } }), 403, 'BAD_ORIGIN')
  await expectError(call(A, 'PATCH', '/household', body, { headers: { Origin: 'null' } }), 403, 'BAD_ORIGIN')
  await expectError(call(A, 'PATCH', '/household', body, { headers: { 'Content-Type': 'text/plain' } }), 400)
  await expectError(call(A, 'PATCH', '/household', null, { raw: '{broken' }), 400)
  const r = await fetch(`${BASE}/api/household`, { method: 'PATCH', headers: { Cookie: A.cookie, 'Content-Type': 'application/json' }, body: '{"name":"X"}' })
  assert.equal(r.status, 403) // no Origin at all
})

// ---------- what the routes do

test('people: add, change, delete with their items; someone with a login stays', async () => {
  const id = uid()
  await ok(A, 'POST', '/people', { id, name: 'Baby E', age_group: 'baby' })
  await ok(A, 'POST', '/people', { id, name: 'Baby E', age_group: 'baby' }) // twice is harmless
  await ok(A, 'PATCH', `/people/${id}`, { name: 'Child E', age_group: 'child' })
  const t = await makeTrip(A, [item({ person_id: id }), item({ packer_id: id })], { people: [A.me, id] })
  await ok(A, 'DELETE', `/people/${id}`)
  const after = await ok(A, 'GET', `/trips/${t.id}`)
  assert.equal(after.items.length, 1)
  assert.equal(after.items[0].packer_id, null)
  assert.ok(after.rev > 0)
  await expectError(call(A, 'DELETE', `/people/${A.me}`), 409, 'HAS_LOGIN')
  await expectError(call(A, 'PATCH', `/people/${A.me}`, { name: '  ' }), 400, 'INVALID_NAME')
  await expectError(call(A, 'PATCH', `/people/${A.me}`, { email: 'x@example.com' }), 400)
  await ok(A, 'DELETE', `/trips/${t.id}`)
})

test('trips: made in one go, sending twice is harmless, counts are right', async () => {
  const fam = A
  const t = trip(fam)
  const items = [
    item({ packed: 1 }), item(), item({ state: 'maybe', suggested: 'maybe' }), item({ state: 'removed' }),
    item({ name: "It's \"odd\" → ☃", item_key: 'c:odd' }),
  ]
  await ok(fam, 'POST', '/trips', { trip: t, items })
  await ok(fam, 'POST', '/trips', { trip: t, items })
  const got = await ok(fam, 'GET', `/trips/${t.id}`)
  assert.deepEqual(got.items, items)
  assert.deepEqual(got.trip.settings, settings)
  assert.deepEqual(got.trip.people, fam.people)
  const s = (await ok(fam, 'GET', '/trips')).trips.find((x) => x.id === t.id)
  assert.equal(s.total, 3)
  assert.equal(s.packed, 1)
  for (const over of [{ start_date: '2027-02-15' }, { start_date: '2027-02-30' }, { end_date: '2029-01-01' }])
    await expectError(call(fam, 'POST', '/trips', { trip: trip(fam, over), items: [] }), 400, 'INVALID_DATES')
  await ok(fam, 'DELETE', `/trips/${t.id}`)
  await expectError(call(fam, 'GET', `/trips/${t.id}`), 404)
})

test('trips: a big family list fits', async () => {
  const items = Array.from({ length: 400 }, (_, i) => item({ person_id: A.people[i % 4], name: `Thing number ${i}`, item_key: `c:thing number ${i}` }))
  const t = await makeTrip(A, items)
  assert.equal((await ok(A, 'GET', `/trips/${t.id}`)).items.length, 400)
  await ok(A, 'DELETE', `/trips/${t.id}`)
})

test('trips: taking a person off removes their items only', async () => {
  const t = await makeTrip(A, [item(), item({ person_id: A.people[2] }), item({ person_id: A.people[3] })])
  await ok(A, 'PATCH', `/trips/${t.id}`, { people: A.people.slice(0, 3), name: 'New name' })
  const got = await ok(A, 'GET', `/trips/${t.id}`)
  assert.deepEqual(got.items.map((i) => i.person_id), [null, A.people[2]])
  assert.equal(got.trip.name, 'New name')
  assert.equal(got.rev, 1)
  await expectError(call(A, 'PATCH', `/trips/${t.id}`, { end_date: '2027-02-01' }), 400, 'INVALID_DATES')
  await ok(A, 'DELETE', `/trips/${t.id}`)
})

test('items: two phones changing different things both win', async () => {
  const t = await makeTrip(A)
  const i = t.items[0].id
  await Promise.all([
    ok(A, 'POST', `/trips/${t.id}/ops`, { ops: [patch(i, { packed: 1 })] }),
    ok(A, 'POST', `/trips/${t.id}/ops`, { ops: [patch(i, { qty: 7 })] }),
  ])
  const got = await ok(A, 'GET', `/trips/${t.id}`)
  assert.equal(got.items[0].packed, 1)
  assert.equal(got.items[0].qty, 7)
  assert.equal(got.rev, 2)
  assert.deepEqual(await ok(A, 'GET', `/trips/${t.id}?rev=2`), { rev: 2 })
  assert.equal((await ok(A, 'GET', `/trips/${t.id}?rev=1`)).items.length, 1)
  await ok(A, 'DELETE', `/trips/${t.id}`)
})

test('items: the same changes sent twice give the same result; order is kept', async () => {
  const t = await makeTrip(A)
  const row = item({ origin: 'manual', suggested: null, rule_qty: null, reason: null, item_key: 'c:teddy', name: 'Teddy' })
  const ops = [insert(row), patch(row.id, { packed: 1 }), patch(row.id, { packed: 0, qty: 2 })]
  const one = await ok(A, 'POST', `/trips/${t.id}/ops`, { ops })
  assert.deepEqual(one.items, [{ ...row, qty: 2 }])
  const two = await ok(A, 'POST', `/trips/${t.id}/ops`, { ops })
  assert.deepEqual(two.items, one.items)
  assert.deepEqual([two.missing, two.rejected], [[], []])
  assert.deepEqual((await ok(A, 'POST', `/trips/${t.id}/ops`, { ops: [ops[0]] })).missing, [])
  assert.equal((await ok(A, 'GET', `/trips/${t.id}`)).items.length, 2)
  await ok(A, 'DELETE', `/trips/${t.id}`)
})

test('items: fixed fields and nonsense are rejected, the rest goes through', async () => {
  const t = await makeTrip(A)
  const i = t.items[0].id
  const sets = [
    { origin: 'manual' }, { item_key: 'x' }, { trip_id: uid() }, { rule_qty: 1 }, { id: uid() }, { qty: 0 }, { qty: 100 },
    { qty: 1.5 }, { packed: 2 }, { packed: true }, { state: 'gone' }, { name: '' }, { name: 'x'.repeat(61) }, { category: 'x' }, {},
    { 'packed = 1 --': 1 }, { constructor: 1 },
  ]
  const ops = [...sets.map((s) => patch(i, s)), patch(i, { packed: 1 })]
  const r = await ok(A, 'POST', `/trips/${t.id}/ops`, { ops })
  assert.equal(r.rejected.length, sets.length)
  assert.deepEqual(r.items, [{ ...t.items[0], packed: 1 }])
  await expectError(call(A, 'POST', `/trips/${t.id}/ops`, { ops: Array.from({ length: 51 }, () => patch(i, { packed: 1 })) }), 400)
  await expectError(call(A, 'POST', `/trips/${t.id}/ops`, { ops: [] }), 400)
  await ok(A, 'DELETE', `/trips/${t.id}`)
})

test('always and never: set, change, take away, also with odd characters', async () => {
  const prefs = async () => (await ok(A, 'GET', '/me')).household.prefs
  const key = 'c:mum\'s "odd" | $.x → ☃'
  const p = { key, personId: A.people[2], pref: 'always', name: 'Odd', category: 'other' }
  await ok(A, 'POST', '/prefs', p)
  await ok(A, 'POST', '/prefs', { ...p, key: 'socks', personId: null })
  await ok(A, 'POST', '/prefs', { ...p, pref: 'never' })
  assert.deepEqual(await prefs(), {
    [`${key}|${A.people[2]}`]: { pref: 'never', name: 'Odd', category: 'other' }, 'socks|': { pref: 'always', name: 'Odd', category: 'other' },
  })
  await ok(A, 'POST', '/prefs', { ...p, pref: null })
  await ok(A, 'POST', '/prefs', { ...p, key: 'socks', personId: null, pref: null })
  assert.deepEqual(await prefs(), {})
  await expectError(call(A, 'POST', '/prefs', { ...p, pref: 'sometimes' }), 400)
})

test('history: finished trips and pasted lists, without untouched «maybe»', async () => {
  const past = { start_date: '2026-02-01', end_date: '2026-02-03' }
  const t1 = await makeTrip(A, [
    item({ packed: 1 }), item({ state: 'removed' }), item({ state: 'maybe', suggested: 'maybe' }), item({ state: 'maybe', suggested: 'before' }),
  ], past)
  const t2 = await makeTrip(A, [item({ origin: 'import' })], { imported: true, start_date: '2099-01-01', end_date: '2099-01-01' })
  const t3 = await makeTrip(A, [item()], { start_date: '2099-01-01', end_date: '2099-01-02' })
  const r = (await ok(A, 'GET', '/history')).trips
  assert.deepEqual(r.map((t) => [t.id, t.items.length]), [[t2.id, 1], [t1.id, 3]])
  for (const t of [t1, t2, t3]) await ok(A, 'DELETE', `/trips/${t.id}`)
})

test('something missed is kept for learning but is not counted as packed or unpacked', async () => {
  const t = await makeTrip(A, [item({ packed: 1 }), item({ origin: 'review', review: 'missed', suggested: null })])
  await ok(A, 'PATCH', `/trips/${t.id}`, { reviewed: true })
  const s = (await ok(A, 'GET', '/trips')).trips.find((x) => x.id === t.id)
  assert.deepEqual([s.total, s.packed, !!s.reviewed_at], [1, 1, true])
  await ok(A, 'DELETE', `/trips/${t.id}`)
})

test('delete everything: the family, its logins and codes are gone, others are untouched', async () => {
  const c = await makeFamily('gone')
  await makeTrip(c)
  const hid = db.prepare('select household_id h from people where id = ?').get(c.me).h
  const was = snapshot(A)
  await ok(c, 'DELETE', '/household')
  await expectError(call(c, 'GET', '/me'), 401)
  for (const [sql, arg] of [
    ['select count(*) n from households where id = ?', hid], ['select count(*) n from people where household_id = ?', hid],
    ['select count(*) n from trips where household_id = ?', hid], ['select count(*) n from sessions where email = ?', c.email],
    ['select count(*) n from login_codes where email = ?', c.email],
  ]) assert.equal(db.prepare(sql).get(arg).n, 0, sql)
  assert.equal(db.prepare('select count(*) n from items where trip_id not in (select id from trips)').get().n, 0)
  assert.equal(snapshot(A), was)
})

test('unknown addresses answer 404', async () => {
  await expectError(call(A, 'GET', '/nope'), 404)
  await expectError(call(A, 'PUT', '/me', {}), 404)
  await expectError(call(A, 'GET', '/people'), 404)
})
