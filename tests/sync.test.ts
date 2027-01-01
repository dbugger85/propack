import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fromTyped } from '../src/lib/makeItems.ts'
import type { ItemRow, Op, OpsResult, Trip, TripData } from '../src/lib/types.ts'
import { applyOps } from '../src/sync/ops.ts'
import { createTripSync, POLL_MAX_MS, POLL_MS } from '../src/sync/tripSync.ts'

const trip = { id: 't' } as Trip
const fail = (status: number) => Object.assign(new Error(), { status })
const tick = (id: string, packed: 0 | 1 = 1): Op => ({ opId: `${id}${packed}`, tripId: 't', kind: 'patch', id, set: { packed } })
const settle = () => new Promise((r) => setTimeout(r, 5))

/** A tiny server with two items. Answers can be held back, to let things overtake each other */
function fakeServer() {
  const rows: ItemRow[] = ['a', 'b'].map((id) => ({ ...fromTyped(id, null), id }))
  const s = {
    data: { rev: 1, trip, items: rows } as TripData,
    asked: [] as (number | undefined)[], error: null as Error | null,
    hold: null as Promise<void> | null,
    change(ops: Op[]) { s.data = { ...s.data, rev: s.data.rev + 1, items: applyOps(s.data.items, ops) } },
    async trip(_: string, rev?: number): Promise<TripData | { rev: number }> {
      s.asked.push(rev)
      if (s.error) throw s.error
      const answer = rev === s.data.rev ? { rev } : s.data
      if (s.hold) await s.hold
      return answer
    },
    async ops(_: string, ops: Op[]): Promise<OpsResult> {
      if (s.error) throw s.error
      s.change(ops)
      const ids = ops.map((o) => (o.kind === 'insert' ? o.row.id : o.id))
      return { rev: s.data.rev, items: s.data.items.filter((i) => ids.includes(i.id)), rejected: [], missing: [] }
    },
  }
  return s
}
const start = async () => {
  const server = fakeServer()
  const sync = createTripSync('t', server, () => 'error')
  await sync.poll()
  const packed = () => applyOps(sync.get().server?.items ?? [], sync.get().queue).filter((i) => i.packed).map((i) => i.id)
  return { server, sync, packed }
}

test('live: news arrives, and nothing is fetched when nothing is new', async () => {
  const { server, sync, packed } = await start()
  const before = sync.get().server
  await sync.poll()
  assert.equal(sync.get().server, before)
  server.change([tick('a')])
  await sync.poll()
  assert.deepEqual(packed(), ['a'])
  assert.deepEqual(server.asked, [undefined, 1, 1])
})
test('live: the partner’s change just before ours is not skipped', async () => {
  const { server, sync, packed } = await start()
  server.change([tick('a')]) // the partner, not seen here yet
  sync.push([tick('b')])
  await settle()
  assert.deepEqual(packed(), ['b'])
  await sync.poll()
  assert.deepEqual(packed(), ['a', 'b'])
})
test('live: an answer older than our own confirmed tick is thrown away, and the tick never blinks', async () => {
  const { server, sync, packed } = await start()
  server.change([tick('a')])
  let release = () => {}
  server.hold = new Promise((r) => { release = r })
  const poll = sync.poll() // the answer is made now, without b, and is slow
  const seen: string[][] = []
  sync.push([tick('b')])
  sync.subscribe(() => seen.push(packed()))
  await settle()
  server.hold = null
  release()
  await poll
  assert.deepEqual(packed(), ['a', 'b'])
  assert.ok(seen.every((p) => p.includes('b')))
})
test('live: rows that are gone on the server disappear here', async () => {
  const { server, sync } = await start()
  server.data = { ...server.data, rev: 2, items: server.data.items.slice(1) }
  await sync.poll()
  assert.deepEqual(sync.get().server!.items.map((i) => i.id), ['b'])
})
test('live: no answer keeps the list and asks less often; a deleted trip or ended login stops', async () => {
  const { server, sync } = await start()
  assert.equal(sync.wait(), POLL_MS)
  server.error = fail(0)
  await sync.poll()
  assert.equal(sync.wait(), POLL_MS * 2)
  for (let i = 0; i < 9; i++) await sync.poll()
  assert.equal(sync.wait(), POLL_MAX_MS)
  assert.equal(sync.get().server!.items.length, 2)
  server.error = null
  await sync.poll()
  assert.deepEqual([sync.wait(), sync.get().loadError], [POLL_MS, null])
  server.error = fail(401)
  await sync.poll()
  assert.deepEqual([sync.wait(), sync.get().loggedOut], [null, true])
  server.error = fail(404)
  await sync.poll()
  assert.deepEqual([sync.wait(), sync.get().server, sync.get().loadError], [null, null, 'gone'])
})
test('live: a failed save says so and the tick goes back', async () => {
  const { server, sync, packed } = await start()
  server.error = fail(0)
  sync.push([tick('a')])
  assert.deepEqual(packed(), ['a'])
  await settle()
  assert.deepEqual([packed(), sync.get().saveError], [[], 'Not saved. Check the internet and try again'])
})
