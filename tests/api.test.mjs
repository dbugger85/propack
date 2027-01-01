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

const fill = (path) => path.replace(/:\w+/, uid())

test('not logged in: every route except login answers 401', async () => {
  const expired = await login(address('old'))
  db.prepare("update sessions set expires_at = '2020-01-01T00:00:00.000Z' where email = ?").run(expired.email)
  for (const user of [null, { cookie: 'propack=made-up' }, { cookie: 'propack=' }, expired])
    for (const r of ROUTES.filter((r) => r.access !== 'open')) await expectError(call(user, r.method, fill(r.path)), 401, 'NOT_LOGGED_IN')
  assert.deepEqual(ROUTES.filter((r) => r.access === 'open').map((r) => r.path), ['/login/start', '/login/verify', '/friend/:code'])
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
  'DELETE /members/:id': () => expectError(call(B, 'DELETE', `/members/${A.me}`), 404),
  'POST /invite': () => ok(B, 'POST', '/invite'),
  'DELETE /invite': async () => {
    await ok(A, 'POST', '/invite')
    await ok(B, 'DELETE', '/invite')
    assert.ok((await ok(A, 'GET', '/me')).household.invite)
    await ok(A, 'DELETE', '/invite')
  },
  'GET /invite/:code': () => expectError(call(B, 'GET', `/invite/${uid()}`), 404, 'INVITE_UNKNOWN'),
  'POST /invite/:code/join': () => expectError(call(B, 'POST', `/invite/${uid()}/join`, { personId: A.people[1] }), 404, 'INVITE_UNKNOWN'),
  'GET /friend-invites': async () => {
    await ok(A, 'POST', '/friend-invites')
    assert.deepEqual(await ok(B, 'GET', '/friend-invites'), { unused: 0 })
  },
  'POST /friend-invites': () => ok(B, 'POST', '/friend-invites'),
  'DELETE /friend-invites': async () => {
    await ok(B, 'DELETE', '/friend-invites')
    assert.deepEqual(await ok(A, 'GET', '/friend-invites'), { unused: 1 })
    await ok(A, 'DELETE', '/friend-invites')
  },
  'GET /friend/:code': () => expectError(call(B, 'GET', `/friend/${uid()}`), 404, 'FRIEND_LINK_GONE'),
  'POST /prefs': async () => {
    const p = { key: 'socks', pref: 'never', name: 'Socks', category: 'clothes' }
    await expectError(call(B, 'POST', '/prefs', { ...p, personId: A.people[2] }), 400)
    await ok(B, 'POST', '/prefs', { ...p, personId: null })
  },
  'POST /kinds': async () => {
    const mine = { pref: 'always', name: 'Sledge', category: 'gear' }
    const kindId = uid()
    await ok(A, 'POST', '/kinds', { id: kindId, set: { name: 'Hut', base: 'cabin', items: { 'c:sledge|': mine } } })
    const before = (await ok(A, 'GET', '/me')).household.kinds
    assert.deepEqual(before, { [kindId]: { name: 'Hut', base: 'cabin', items: { 'c:sledge|': mine } } })
    // B cannot change or delete it, or point at A's people
    await expectError(call(B, 'POST', '/kinds', { id: kindId, set: { name: 'Mine now' } }), 409, 'KIND_NOT_SAVED')
    await ok(B, 'POST', '/kinds', { id: kindId, set: null })
    await expectError(call(B, 'POST', '/kinds', { id: 'ski', set: { items: { [`socks|${A.people[2]}`]: mine } } }), 400)
    assert.deepEqual((await ok(A, 'GET', '/me')).household.kinds, before)
    assert.deepEqual((await ok(B, 'GET', '/me')).household.kinds, {})
    await ok(A, 'POST', '/kinds', { id: kindId, set: null })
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

test('family link: join as a person on the list, then share trips and give items away', async () => {
  const c = await makeFamily('link')
  const t = await makeTrip(c)
  await ok(c, 'POST', '/invite')
  const { code } = (await ok(c, 'GET', '/me')).household.invite
  assert.match(code, /^[a-zA-Z0-9]{24}$/)
  const p = await login(address('partner'))
  const preview = await ok(p, 'GET', `/invite/${code}`)
  assert.deepEqual(preview, { invitedBy: ['Adult A'], candidates: [1, 2, 3].map((i) => ({ id: c.people[i], name: ['Adult B', 'Child C', 'Child D'][i - 1] })), member: false })
  await expectError(call(p, 'GET', '/trips'), 403) // looking is not joining
  const me = await ok(p, 'POST', `/invite/${code}/join`, { personId: c.people[1] })
  assert.equal(me.me, c.people[1])
  await ok(p, 'POST', `/invite/${code}/join`, { personId: c.people[1] }) // twice is fine
  assert.equal((await ok(p, 'GET', `/invite/${code}`)).member, true)
  await ok(p, 'POST', `/trips/${t.id}/ops`, { ops: [patch(t.items[0].id, { packer_id: c.me })] })
  assert.equal((await ok(c, 'GET', `/trips/${t.id}`)).items[0].packer_id, c.me)

  // That person is taken now, also for A themselves; a new name works
  const q = await login(address('q'))
  await expectError(call(q, 'POST', `/invite/${code}/join`, { personId: c.people[1] }), 409, 'PERSON_TAKEN')
  await expectError(call(q, 'POST', `/invite/${code}/join`, { personId: c.me }), 409, 'PERSON_TAKEN')
  await expectError(call(q, 'POST', `/invite/${code}/join`, { personId: A.people[1] }), 409, 'PERSON_TAKEN')
  await expectError(call(q, 'POST', `/invite/${code}/join`, { name: ' ' }), 400, 'INVALID_NAME')
  assert.equal((await ok(q, 'POST', `/invite/${code}/join`, { name: 'Granny' })).people.length, 5)

  // Removing a login: out at once, the person and their items stay
  await ok(c, 'DELETE', `/members/${me.me}`)
  await expectError(call(p, 'GET', `/trips/${t.id}`), 401)
  const left = (await ok(c, 'GET', '/me')).people
  assert.ok(left.some((x) => x.id === me.me && x.email === null))
  // Leaving, until one is left
  await ok(q, 'DELETE', `/members/${left.find((x) => x.name === 'Granny').id}`)
  await expectError(call(q, 'GET', '/me'), 401)
  await expectError(call(c, 'DELETE', `/members/${c.me}`), 409, 'LAST_MEMBER')
  await ok(c, 'GET', '/me')
})

test('family link: two at once cannot be the same person, or both leave the family empty', async () => {
  const c = await makeFamily('race')
  await ok(c, 'POST', '/invite')
  const { code } = (await ok(c, 'GET', '/me')).household.invite
  const [x, y] = [await login(address('x')), await login(address('y'))]
  const r = await Promise.all([x, y].map((u) => call(u, 'POST', `/invite/${code}/join`, { personId: c.people[1] })))
  assert.deepEqual(r.map((z) => z.status).sort(), [200, 409])
  const out = await Promise.all([c.me, c.people[1]].map((id) => call(c, 'DELETE', `/members/${id}`)))
  assert.ok(out.filter((z) => z.status === 200).length <= 1)
  assert.equal(db.prepare('select count(*) n from people where email is not null and household_id = (select household_id from people where id = ?)').get(c.me).n, 1)
})

test('family link: old, stopped and replaced links do not work', async () => {
  const c = await makeFamily('links')
  const u = await login(address('u'))
  const link = async () => (await ok(c, 'GET', '/me')).household.invite
  await ok(c, 'POST', '/invite')
  const first = (await link()).code
  await ok(c, 'POST', '/invite')
  const second = (await link()).code
  await expectError(call(u, 'GET', `/invite/${first}`), 404, 'INVITE_UNKNOWN')
  await expectError(call(u, 'POST', `/invite/${first}/join`, { name: 'U' }), 404, 'INVITE_UNKNOWN')
  db.prepare("update households set invite_expires_at = '2020-01-01T00:00:00.000Z' where invite_code = ?").run(second)
  for (const r of [call(u, 'GET', `/invite/${second}`), call(u, 'POST', `/invite/${second}/join`, { name: 'U' })]) await expectError(r, 410, 'INVITE_EXPIRED')
  assert.equal(await link(), null)
  await ok(c, 'POST', '/invite')
  const third = (await link()).code
  await ok(c, 'DELETE', '/invite')
  await expectError(call(u, 'GET', `/invite/${third}`), 404)
  assert.deepEqual(await ok(u, 'GET', '/me'), { email: u.email, household: null })
})

test('family link: an empty family made by mistake is given up, one with trips is not', async () => {
  const c = await makeFamily('host')
  await ok(c, 'POST', '/invite')
  const { code } = (await ok(c, 'GET', '/me')).household.invite
  const busy = await makeFamily('busy')
  await makeTrip(busy)
  const was = snapshot(busy)
  await expectError(call(busy, 'POST', `/invite/${code}/join`, { personId: c.people[1] }), 409, 'ALREADY_IN_FAMILY')
  await expectError(call(busy, 'POST', `/invite/${code}/join`, { name: 'Busy' }), 409, 'ALREADY_IN_FAMILY')
  assert.equal(snapshot(busy), was)
  const empty = await makeFamily('empty')
  await expectError(call(empty, 'POST', `/invite/${code}/join`, { personId: c.me }), 409, 'PERSON_TAKEN')
  assert.equal((await ok(empty, 'GET', '/me')).me, empty.me) // still there after the failed try
  assert.equal((await ok(empty, 'POST', `/invite/${code}/join`, { personId: c.people[1] })).me, c.people[1])
  assert.equal(db.prepare('select count(*) n from people where id = ?').get(empty.me).n, 0)
})

test('the place for the forecast: kept rounded, wrong ones refused', async () => {
  const c = await makeFamily('place')
  const t = await makeTrip(c)
  const { trip } = await ok(c, 'GET', `/trips/${t.id}`)
  assert.equal(trip.settings.place, null)
  const set = (place) => call(c, 'PATCH', `/trips/${t.id}`, { settings: { ...trip.settings, destination: 'Somewhere', place } })
  assert.equal((await set({ lat: 60.12345, lon: -10.5, extra: 1 })).status, 200)
  assert.deepEqual((await ok(c, 'GET', `/trips/${t.id}`)).trip.settings.place, { lat: 60.12, lon: -10.5 })
  for (const bad of [{ lat: 91, lon: 0 }, { lat: 1 }, { lat: '1', lon: 1 }, 'x', [1, 2]]) await expectError(set(bad), 400)
})

test('limits: 1000 items in a trip, 300 trips in a family', async () => {
  const c = await makeFamily('limits')
  const t = await makeTrip(c, Array.from({ length: 999 }, () => item()))
  const [a, b] = [insert(item()), insert(item())]
  const r = await ok(c, 'POST', `/trips/${t.id}/ops`, { ops: [a, b, patch(t.items[0].id, { packed: 1 })] })
  assert.deepEqual([r.rejected, r.items.length], [[b.opId], 2])
  const add = db.prepare("insert into trips (id, household_id, name, trip_type, start_date, end_date, settings, people, created_at) select ?, household_id, 'x', 'ski', '2027-01-01', '2027-01-01', '{}', '[]', 'x' from people where id = ?")
  for (let i = 0; i < 299; i++) add.run(uid(), c.me)
  await expectError(call(c, 'POST', '/trips', { trip: trip(c), items: [] }), 409, 'TOO_MANY_TRIPS')
  await ok(c, 'POST', '/trips', { trip: trip(c, { id: t.id }), items: [] }) // sending an old one again is still fine
})
test('family link: someone taken out cannot come back with it', async () => {
  const c = await makeFamily('out')
  await ok(c, 'POST', '/invite')
  const { code } = (await ok(c, 'GET', '/me')).household.invite
  const p = await login(address('p'))
  await ok(p, 'POST', `/invite/${code}/join`, { personId: c.people[1] })
  await ok(c, 'DELETE', `/members/${c.people[1]}`)
  const again = await login(p.email)
  await expectError(call(again, 'POST', `/invite/${code}/join`, { personId: c.people[1] }), 404, 'INVITE_UNKNOWN')
  // A removal that is refused (the last login) leaves the link alone
  await ok(c, 'POST', '/invite')
  await expectError(call(c, 'DELETE', `/members/${c.me}`), 409, 'LAST_MEMBER')
  assert.ok((await ok(c, 'GET', '/me')).household.invite)
})

test('kinds of trips: make, change, hide, reset, delete, and trips of an own kind', async () => {
  const c = await makeFamily('kinds')
  const kinds = async () => (await ok(c, 'GET', '/me')).household.kinds
  const save = (id, set) => call(c, 'POST', '/kinds', { id, set })
  const sledge = { pref: 'always', name: 'Sledge', category: 'gear', qty: 2 }
  const id = uid()
  await expectError(save(id, { name: 'Half' }), 409, 'KIND_NOT_SAVED') // an own kind needs a name and a start
  assert.equal((await save(id, { name: 'Hut', base: 'cabin' })).status, 200)
  // Two phones at once: both things are kept
  await Promise.all([save(id, { items: { 'c:sledge|*': sledge } }), save(id, { items: { [`socks|${c.me}`]: { pref: 'never', name: 'Socks', category: 'clothes' } } })])
  assert.deepEqual((await kinds())[id].items, { 'c:sledge|*': sledge, [`socks|${c.me}`]: { pref: 'never', name: 'Socks', category: 'clothes' } })
  // A new answer without a number drops the old number; null takes an answer away
  await save(id, { items: { 'c:sledge|*': { ...sledge, qty: undefined }, [`socks|${c.me}`]: null } })
  assert.deepEqual((await kinds())[id].items, { 'c:sledge|*': { pref: 'always', name: 'Sledge', category: 'gear' } })
  await save('ski', { name: 'Alpine', hidden: true })
  assert.deepEqual((await kinds()).ski, { name: 'Alpine', hidden: true })
  await save('ski', { hidden: null, name: null })
  assert.deepEqual((await kinds()).ski, {})
  for (const [k, set] of [['ski', { base: 'city' }], [id, { removed: true }], ['ski', { removed: 1 }], ['x', { name: 'X', base: 'ski' }], ['__proto__', { name: 'X' }], [id, {}], [id, { name: null }], [id, { name: '' }], [id, { base: 'moon' }],
    [id, { items: { socks: sledge } }], [id, { items: { '|': sledge } }], [id, { items: { [`socks|${uid()}`]: sledge } }], [id, { items: { 'socks|*': { ...sledge, qty: 0 } } }], [id, { items: [] }], [id, 5]])
    await expectError(save(k, set), 400)
  const big = Object.fromEntries(Array.from({ length: 499 }, (_, i) => [`c:${'x'.repeat(60)}${i}|*`, { ...sledge, name: 'y'.repeat(60) }]))
  const r = []
  for (let i = 0; i < 4; i++) r.push((await save(uid(), { name: 'Big', base: 'ski', items: big })).status)
  assert.ok(r.includes(409), String(r)) // there is a limit
  const t = trip(c, { trip_type: 'cabin', kind: id, start_date: '2026-02-01', end_date: '2026-02-03' })
  await ok(c, 'POST', '/trips', { trip: t, items: [item({ packed: 1 })] })
  assert.equal((await ok(c, 'GET', `/trips/${t.id}`)).trip.kind, id)
  assert.equal((await ok(c, 'GET', '/history')).trips[0].kind, id)
  await expectError(call(c, 'POST', '/trips', { trip: trip(c, { kind: 'ski' }), items: [] }), 400)
  await ok(c, 'POST', '/kinds', { id, set: null })
  assert.equal((await kinds())[id], undefined)
  assert.equal((await save(id, { items: { 'socks|*': sledge } })).status, 409) // a late change from another phone does not bring it back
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
  ]) assert.equal(db.prepare(sql).get(arg).n, 0, sql)
  assert.equal(db.prepare('select count(*) n from items where trip_id not in (select id from trips)').get().n, 0)
  assert.equal(snapshot(A), was)
})

test('unknown addresses answer 404', async () => {
  await expectError(call(A, 'GET', '/nope'), 404)
  await expectError(call(A, 'PUT', '/me', {}), 404)
  await expectError(call(A, 'GET', '/people'), 404)
})
