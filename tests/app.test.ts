import assert from 'node:assert/strict'
import { test } from 'node:test'
import { codeHash, newCode, newToken, sameHash } from '../functions/_lib/auth.ts'
import { addDays, dateRange, nightsBetween } from '../src/lib/format.ts'
import { fromTyped } from '../src/lib/makeItems.ts'
import type { Op } from '../src/lib/types.ts'
import { applyOps, mergeRows } from '../src/sync/ops.ts'

test('login codes are 6 digits, tokens are long, hashes depend on the address', async () => {
  for (let i = 0; i < 500; i++) assert.match(newCode(), /^\d{6}$/)
  assert.ok(newToken().length >= 43 && newToken() !== newToken())
  const s = 's'.repeat(32)
  const a = await codeHash(s, 'a@example.com', '123456')
  assert.ok(!sameHash(a, await codeHash(s, 'b@example.com', '123456')))
  assert.ok(sameHash(a, await codeHash(s, 'a@example.com', '123456')))
  await assert.rejects(codeHash('', 'a@example.com', '123456'))
})
test('dates', () => {
  assert.equal(nightsBetween('2027-03-26', '2027-03-29'), 3) // over the clock change
  assert.equal(addDays('2027-12-31', 1), '2028-01-01')
  assert.equal(dateRange('2027-02-12', '2027-02-14'), '12–14 Feb 2027')
  assert.equal(dateRange('2027-01-30', '2027-02-02'), '30 Jan – 2 Feb 2027')
  assert.equal(dateRange('2027-12-30', '2028-01-02'), '30 Dec 2027 – 2 Jan 2028')
})
test('typed items: number, known name, own name', () => {
  const pick = (t: string) => { const r = fromTyped(t, null); return [r.name, r.qty, r.item_key, r.category] }
  assert.deepEqual(pick('3 x socks'), ['Socks', 3, 'socks', 'clothes'])
  assert.deepEqual(pick('ukulele'), ['Ukulele', 1, 'c:ukulele', 'other'])
  assert.deepEqual(pick('0 x rope'), ['Rope', 1, 'c:rope', 'other'])
})
test('applyOps: insert, patch, unknown id, order; the server copy is never changed', () => {
  const row = fromTyped('ukulele', null)
  const server = [fromTyped('rope', null)]
  const was = structuredClone(server)
  const op = (o: object) => ({ opId: 'x', tripId: 't', ...o }) as Op
  const out = applyOps(server, [
    op({ kind: 'insert', row }), op({ kind: 'insert', row }), op({ kind: 'patch', id: row.id, set: { qty: 2 } }),
    op({ kind: 'patch', id: row.id, set: { qty: 3 } }), op({ kind: 'patch', id: 'nobody', set: { qty: 9 } }),
  ])
  assert.deepEqual(out, [server[0], { ...row, qty: 3 }])
  assert.deepEqual(server, was)
  assert.deepEqual(mergeRows(server, [{ ...row }, { ...server[0], packed: 1 }]), [{ ...server[0], packed: 1 }, row])
})
