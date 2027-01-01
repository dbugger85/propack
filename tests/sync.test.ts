import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fromTyped } from '../src/lib/makeItems.ts'
import { createSaved } from '../src/lib/saved.ts'
import type { ItemRow, Op, OpsResult, Trip, TripData, TripSummary } from '../src/lib/types.ts'
import { applyOps } from '../src/sync/ops.ts'
import { createSync, POLL_MAX_MS, POLL_MS, RETRY_MS, SEND_MS } from '../src/sync/sync.ts'

const fail = (status: number) => Object.assign(new Error(), { status })
const tick = (id: string, packed: 0 | 1 = 1, tripId = 't'): Op => ({ opId: `${tripId}${id}${packed}`, tripId, kind: 'patch', id, set: { packed } })
const settle = () => new Promise((r) => setTimeout(r, 5))

/** localStorage, as far as it is used here. full = nothing more can be stored */
function fakeStorage() {
  const s = { full: false } as { full: boolean } & Record<string, unknown>
  const hide = (name: string, value: unknown) => Object.defineProperty(s, name, { value, enumerable: false, writable: true })
  hide('full', false)
  hide('getItem', (k: string) => s[k] ?? null)
  hide('setItem', (k: string, v: string) => { if (s.full) throw new Error('full'); s[k] = v })
  hide('removeItem', (k: string) => { delete s[k] })
  return s as unknown as Storage & { full: boolean }
}
/** A tiny server with trips of two items. Answers can be held back, to let things overtake each other */
function fakeServer() {
  const make = (id: string): TripData => ({ rev: 1, trip: { id } as Trip, items: ['a', 'b'].map((i): ItemRow => ({ ...fromTyped(i, null), id: i })) })
  const s = {
    data: { t: make('t'), u: make('u') } as Record<string, TripData>,
    asked: [] as (number | undefined)[], sent: [] as string[][], error: null as Error | null,
    hold: null as Promise<void> | null, refuse: [] as string[],
    change(ops: Op[], id = 't') { s.data[id] = { ...s.data[id], rev: s.data[id].rev + 1, items: applyOps(s.data[id].items, ops) } },
    async trip(id: string, rev?: number): Promise<TripData | { rev: number }> {
      s.asked.push(rev)
      if (s.error) throw s.error
      const answer = rev === s.data[id].rev ? { rev } : s.data[id]
      if (s.hold) await s.hold
      return answer
    },
    async trips() { return { trips: [] } },
    async ops(id: string, ops: Op[]): Promise<OpsResult> {
      if (s.error) throw s.error
      s.sent.push(ops.map((o) => o.opId))
      const rejected = ops.filter((o) => s.refuse.includes(o.opId)).map((o) => o.opId)
      const good = ops.filter((o) => !rejected.includes(o.opId))
      s.change(good, id)
      const ids = good.map((o) => (o.kind === 'insert' ? o.row.id : o.id))
      return { rev: s.data[id].rev, items: s.data[id].items.filter((i) => ids.includes(i.id)), rejected, missing: [] }
    },
  }
  return s
}
/** The app on one phone. Opening it again with the same storage = the app was closed and started */
function open(server = fakeServer(), storage = fakeStorage()) {
  let timer: { run: () => void; ms: number } | null = null
  const saved = createSaved(() => storage, 'a@example.com')
  const sync = createSync({
    saved, api: server, alone: (run) => run().then(() => true),
    later: (run, ms) => { const t = { run, ms }; timer = t; return () => { if (timer === t) timer = null } },
  })
  return {
    server, storage, saved, sync,
    wait: () => timer?.ms ?? null,
    async clock() { const t = timer; timer = null; t?.run(); await settle() },
    packed: (id = 't') => applyOps(sync.trip(id).server?.items ?? [], sync.get().queue.filter((o) => o.tripId === id)).filter((i) => i.packed).map((i) => i.id),
  }
}
const start = async () => { const p = open(); await p.sync.poll('t'); return p }

test('live: news arrives, and nothing is fetched when nothing is new', async () => {
  const { server, sync, packed } = await start()
  const before = sync.trip('t')
  await sync.poll('t')
  assert.equal(sync.trip('t'), before)
  server.change([tick('a')])
  await sync.poll('t')
  assert.deepEqual(packed(), ['a'])
  assert.deepEqual(server.asked, [undefined, 1, 1])
})
test('live: the partner’s change just before ours is not skipped', async () => {
  const { server, sync, packed, clock } = await start()
  server.change([tick('a')]) // the partner, not seen here yet
  sync.push([tick('b')])
  await clock()
  assert.deepEqual(packed(), ['b'])
  await sync.poll('t')
  assert.deepEqual(packed(), ['a', 'b'])
})
test('live: an answer older than our own confirmed tick is thrown away, and the tick never blinks', async () => {
  const { server, sync, packed, clock } = await start()
  server.change([tick('a')])
  let release = () => {}
  server.hold = new Promise((r) => { release = r })
  const poll = sync.poll('t') // the answer is made now, without b, and is slow
  const seen: string[][] = []
  sync.push([tick('b')])
  sync.subscribe(() => seen.push(packed()))
  await clock()
  assert.equal(sync.get().queue.length, 0)
  server.hold = null
  release()
  await poll
  assert.deepEqual(packed(), ['a', 'b'])
  assert.ok(seen.length && seen.every((p) => p.includes('b')))
})
test('live: rows that are gone on the server disappear here', async () => {
  const { server, sync } = await start()
  server.data.t = { ...server.data.t, rev: 2, items: server.data.t.items.slice(1) }
  await sync.poll('t')
  assert.deepEqual(sync.trip('t').server!.items.map((i) => i.id), ['b'])
})
test('live: no answer keeps the list and asks less often', async () => {
  const { server, sync } = await start()
  assert.equal(sync.wait('t'), POLL_MS)
  server.error = fail(0)
  await sync.poll('t')
  assert.equal(sync.wait('t'), POLL_MS * 2)
  for (let i = 0; i < 9; i++) await sync.poll('t')
  assert.equal(sync.wait('t'), POLL_MAX_MS)
  assert.equal(sync.trip('t').server!.items.length, 2)
  assert.equal(sync.get().offline, true)
  server.error = null
  await sync.poll('t')
  assert.deepEqual([sync.wait('t'), sync.trip('t').loadError, sync.get().offline], [POLL_MS, null, false])
})

test('sending: a burst of ticks goes in one call, in order', async () => {
  const { server, sync, wait, clock } = await start()
  sync.push([tick('a')])
  sync.push([tick('a', 0)])
  sync.push([tick('b')])
  assert.equal(wait(), SEND_MS)
  await clock()
  assert.deepEqual(server.sent, [['ta1', 'ta0', 'tb1']])
  assert.deepEqual([sync.get().queue, wait()], [[], null])
})
test('offline: ticks survive closing the app, are retried more and more slowly, and arrive', async () => {
  const one = await start()
  const { server } = one
  server.error = fail(0)
  one.sync.push([tick('a')])
  for (const ms of [...RETRY_MS, RETRY_MS[2]]) {
    await one.clock()
    assert.equal(one.wait(), ms)
  }
  one.sync.push([{ opId: 'n', tripId: 't', kind: 'insert', row: { ...fromTyped('Kite', null), id: 'k' } }])
  assert.equal(one.wait(), RETRY_MS[2]) // a new change does not hurry a phone without internet
  one.sync.stop()

  const two = open(server, one.storage)
  assert.deepEqual(two.packed(), ['a'])
  assert.equal(two.sync.get().queue.length, 2)
  assert.equal(two.sync.trip('t').server!.items.length, 2)
  server.error = null
  two.sync.start(false)
  await settle()
  assert.deepEqual(server.sent, [['ta1', 'n']])
  assert.deepEqual(server.data.t.items.map((i) => [i.id, i.packed]), [['a', 1], ['b', 0], ['k', 0]])
  assert.equal(two.sync.get().offline, false)
})
test('offline: contact on the open page sends what waits at once', async () => {
  const { server, sync, clock } = await start()
  server.error = fail(503)
  sync.push([tick('a')])
  await clock()
  server.error = null
  await sync.poll('t')
  await settle()
  assert.deepEqual(server.sent, [['ta1']])
})
test('sending: two trips in turn, at most 50 changes a call', async () => {
  const { server, sync, clock } = await start()
  sync.push([tick('a', 1, 'u'), ...Array.from({ length: 60 }, (_, i) => ({ ...tick('a'), opId: `x${i}` })), tick('b', 1, 'u')])
  await clock()
  assert.deepEqual(server.sent.map((s) => s.length), [2, 50, 10])
})
test('sending: closed between the two writes, the same changes go again and do no harm', async () => {
  const { server, sync, storage, saved, clock } = await start()
  sync.push([tick('a')])
  const queue = saved.read('queue')
  await clock()
  saved.write('queue', queue) // as if the second write never happened
  const again = open(server, storage)
  again.sync.start(false)
  await settle()
  assert.deepEqual([again.packed(), again.sync.get().queue, server.sent.length], [['a'], [], 2])
})
test('sending: refused changes are dropped and counted, the rest carries on', async () => {
  const { server, sync, packed, clock } = await start()
  server.refuse = ['ta1']
  sync.push([tick('a'), tick('b')])
  await clock()
  assert.deepEqual([packed(), sync.get().lost, sync.get().queue], [['b'], 1, []])
  sync.forgetLost()
  assert.equal(sync.get().lost, 0)
})
test('login ended: nothing is lost, nothing is sent, until the same person is back', async () => {
  const { server, sync, packed, clock, wait } = await start()
  server.error = fail(401)
  sync.push([tick('a')])
  await clock()
  assert.deepEqual([sync.get().loggedOut, sync.get().queue.length, wait(), sync.wait('t'), packed()], [true, 1, null, null, ['a']])
  server.error = null
  sync.start(true)
  await settle()
  assert.deepEqual([sync.get().queue, server.sent], [[], [['ta1']]])
})
test('a deleted trip: its changes and its copy go, other trips are sent', async () => {
  const { server, sync, saved, clock } = await start()
  const real = server.ops
  server.ops = async (id, ops) => { if (id === 't') throw fail(404); return real(id, ops) }
  sync.push([tick('a'), tick('b', 1, 'u')])
  await clock()
  assert.deepEqual([sync.trip('t'), sync.wait('t'), saved.read('trip:t'), sync.get().queue], [{ server: null, loadError: 'gone' }, null, null, []])
  assert.deepEqual(server.sent, [['ub1']])
})
test('a second tab: neither loses the other’s changes, and both show them', async () => {
  const one = await start()
  const two = open(one.server, one.storage)
  two.sync.trip('t')
  one.server.error = fail(0)
  one.sync.push([tick('a')])
  two.sync.push([tick('b')])
  one.sync.otherTab(one.saved.key('queue'))
  assert.deepEqual([one.packed(), two.packed()], [['a', 'b'], ['a', 'b']])
  one.server.error = null
  await one.sync.flush()
  two.sync.otherTab(two.saved.key('trip:t'))
  two.sync.otherTab(two.saved.key('queue'))
  assert.deepEqual([two.packed(), two.sync.get().queue], [['a', 'b'], []])
})
test('storage full: the changes live in memory and are still sent', async () => {
  const { server, sync, storage, packed, clock } = await start()
  storage.full = true
  sync.push([tick('a')])
  sync.push([tick('b')])
  assert.deepEqual([sync.get().notStored, packed()], [true, ['a', 'b']])
  await clock()
  assert.deepEqual(server.sent, [['ta1', 'tb1']])
  assert.equal(sync.get().queue.length, 0)
})
test('after logging out nothing more is written to the phone', async () => {
  const { server, sync, storage } = await start()
  server.change([tick('a')])
  const late = sync.poll('t')
  sync.stop()
  for (const k of Object.keys(storage)) storage.removeItem(k)
  await late
  sync.push([tick('b')])
  assert.deepEqual(Object.keys(storage), [])
})
test('front page: unsent ticks are counted, old copies are tidied away but never unsent work', async () => {
  const { server, sync, saved } = await start()
  await sync.poll('u')
  const sum = (id: string, end_date: string) => ({ id, end_date, total: 2, packed: 0 }) as TripSummary
  server.error = fail(0)
  sync.push([tick('a')])
  assert.equal(sync.counted(sum('t', '2027-01-01')).packed, 1)
  sync.tidy([sum('t', '2026-01-01'), sum('u', '2026-01-01')], '2026-12-01')
  assert.deepEqual(saved.names('trip:'), ['trip:t'])
  saved.write('trip:x', 1)
  sync.tidy([sum('t', '2027-01-01')], '2026-12-01')
  assert.deepEqual(saved.names('trip:'), ['trip:t'])
})
test('what is stored in an older shape is ignored', () => {
  const s = fakeStorage()
  const saved = createSaved(() => s, 'a@example.com')
  for (const bad of ['{', '5', '{"v":0,"data":[1]}']) {
    s.setItem(saved.key('queue'), bad)
    assert.equal(saved.read('queue'), null)
  }
})
