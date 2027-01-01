import assert from 'node:assert/strict'
import { test } from 'node:test'
import { itemKey, normalise } from '../src/engine/keys.ts'
import { suggest } from '../src/engine/suggest.ts'
import type { StarterItem, TripInput } from '../src/engine/types.ts'

const night = (max: number, plus = 0) => ({ n: 1, per: 'night' as const, plus, max })
const S: StarterItem[] = [
  { key: 'socks', name: 'Socks', category: 'clothes', scope: 'person', rules: [{}], qty: night(7, 1) },
  { key: 't-shirt', name: 'T-shirts', category: 'clothes', scope: 'person', rules: [{}], qty: night(7), aliases: ['tops'] },
  { key: 'ski-helmet', name: 'Ski helmet', category: 'gear', scope: 'person', rules: [{ types: ['ski'] }] },
  { key: 'passport', name: 'Passports', category: 'documents', scope: 'shared', rules: [{ abroad: true }], qty: { n: 1, per: 'traveller' } },
  { key: 'swimsuit', name: 'Swimsuit', category: 'clothes', scope: 'person', rules: [{ types: ['beach'] }, { swimming: true }] },
  { key: 'board-games', name: 'Board games', category: 'fun', scope: 'shared', rules: [{ types: ['cabin'], level: 'maybe' }] },
]
const family = ['A', 'B', 'C', 'D'].map((id) => ({ id, ageGroup: id < 'C' ? ('adult' as const) : ('child' as const) }))
const trip = (over: Partial<TripInput> = {}): TripInput => ({
  type: 'ski', nights: 3, climate: 'cold', flying: false, driving: false, swimming: false, laundry: false, abroad: false, people: family, ...over,
})
const get = (t: TripInput) => suggest(t, S, [], [])
const qty = (t: TripInput, key: string, who: string | null = 'A') => get(t).find((s) => s.key === key && s.personId === who)?.qty

test('1: ski, 3 nights, 4 people', () => {
  const r = get(trip())
  for (const p of family) {
    const mine = r.filter((s) => s.personId === p.id)
    assert.deepEqual(mine.map((s) => [s.key, s.qty, s.place, s.origin]), [
      ['socks', 4, 'list', 'rule'], ['t-shirt', 3, 'list', 'rule'], ['ski-helmet', 1, 'list', 'rule'],
    ])
  }
  assert.equal(r.length, 12)
})
test('2: 10 nights, without and with a washing machine', () => {
  assert.equal(qty(trip({ nights: 10 }), 'socks'), 7)
  assert.equal(qty(trip({ nights: 10, laundry: true }), 'socks'), 5)
  assert.equal(qty(trip({ nights: 10 }), 't-shirt'), 7)
  assert.equal(qty(trip({ nights: 10, laundry: true }), 't-shirt'), 4)
})
test('3: a day trip', () => {
  assert.equal(qty(trip({ nights: 0 }), 'socks'), 1)
  assert.equal(qty(trip({ nights: 0 }), 't-shirt'), undefined)
})
test('4: one passport per traveller, shared and last', () => {
  const r = get(trip({ type: 'city', abroad: true }))
  assert.deepEqual([r.at(-1)!.key, r.at(-1)!.qty, r.at(-1)!.personId], ['passport', 4, null])
})
test('either rule is enough, and «maybe» is kept apart', () => {
  assert.equal(qty(trip({ type: 'beach' }), 'swimsuit'), 1)
  assert.equal(qty(trip({ type: 'city', swimming: true }), 'swimsuit'), 1)
  assert.equal(qty(trip({ type: 'city' }), 'swimsuit'), undefined)
  assert.equal(get(trip({ type: 'cabin' })).find((s) => s.key === 'board-games')!.place, 'maybe')
})
test('23: same input, same output', () => assert.deepEqual(get(trip()), get(trip())))

test('the same item is recognised however it is written', () => {
  assert.equal(normalise('  3 x  Ski   Helmet. '), 'ski helmet')
  assert.equal(itemKey('ski helmet', S), 'ski-helmet')
  assert.equal(itemKey('2 Tops', S), 't-shirt')
  assert.equal(itemKey('Hand  Warmers', S), 'c:hand warmers')
  assert.equal(itemKey('123', S), 'c:123')
})
