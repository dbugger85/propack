// The family's own kinds of trips, and learning per kind
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { reasonText } from '../src/engine/reasons.ts'
import { STARTER } from '../src/engine/starter.ts'
import type { TripInput } from '../src/engine/types.ts'
import { findKind, grouped, itemChange, itemsFromTrip, kindList, kindOf } from '../src/lib/kinds.ts'
import { suggestFor } from '../src/lib/learning.ts'
import { fromTyped } from '../src/lib/makeItems.ts'
import type { HistoryTrip, Household, ItemRow, SavedKind } from '../src/lib/types.ts'

const HUT = '11111111-1111-4111-8111-111111111111'
const home = (kinds: Record<string, SavedKind> = {}): Household => ({ id: 'h', name: 'F', prefs: {}, invite: null, kinds })
const input = (over: Partial<TripInput> = {}): TripInput => ({
  type: 'cabin', kind: HUT, nights: 3, climate: 'mild', flying: false, driving: false, swimming: false, laundry: false, abroad: false,
  people: [{ id: 'a', ageGroup: 'adult' }, { id: 'c', ageGroup: 'child' }], ...over,
})
const sledge = { name: 'Sledge', category: 'gear' as const }
const hut = (items: SavedKind['items'] = {}): Record<string, SavedKind> => ({ [HUT]: { name: 'Hut', base: 'cabin', items } })
const find = (h: Household, key: string, past: HistoryTrip[] = [], t = input()) => suggestFor(t, past, h).filter((s) => s.key === key)
const row = (key: string, over: Partial<ItemRow> = {}) => ({ ...fromTyped(key, null), item_key: key, packed: 1 as const, ...over })
const past = (n: number, kind: string | null, items: ItemRow[], trip_type = 'cabin' as const): HistoryTrip => ({ id: `t${n}`, trip_type, kind, end_date: `2026-0${n}-10`, imported: 0, items })

test('the list of kinds: names, hidden, half-made and deleted ones', () => {
  const h = home({ ...hut(), ski: { name: 'Alpine', hidden: true }, half: { name: 'No start' } })
  assert.deepEqual(kindList(h).map((k) => k.name), ['Beach', 'City', 'Alpine', 'Cabin', 'Camping', 'Tournament', 'Visiting family', 'Hut'])
  assert.equal(findKind(h, 'ski')!.hidden, true)
  assert.equal(kindOf(h, { trip_type: 'cabin', kind: HUT }).name, 'Hut')
  assert.equal(kindOf(home(), { trip_type: 'cabin', kind: HUT }).name, 'Cabin') // deleted
  assert.equal(kindOf({ kinds: undefined }, { trip_type: 'ski' }).name, 'Ski') // a copy saved on the phone long ago
})
test('own things: shared, each person, one person; only on that kind of trip', () => {
  const h = home(hut({ 'c:sledge|': { pref: 'always', ...sledge }, 'c:lamp|*': { pref: 'always', name: 'Lamp', category: 'gear', qty: 2 }, 'c:teddy|c': { pref: 'always', name: 'Teddy', category: 'fun' } }))
  assert.deepEqual(find(h, 'c:sledge').map((s) => [s.personId, s.place, s.reason.kind, s.name]), [[null, 'list', 'own', 'Sledge']])
  assert.deepEqual(find(h, 'c:lamp').map((s) => [s.personId, s.qty]), [['a', 2], ['c', 2]])
  assert.deepEqual(find(h, 'c:teddy').map((s) => s.personId), ['c'])
  assert.deepEqual(find(h, 'c:sledge', [], input({ kind: null })), [])
})
test('left out: for everyone, or everyone but one; a choice here wins over «always» and «never» elsewhere', () => {
  const never = { pref: 'never' as const, name: 'Socks', category: 'clothes' as const }
  assert.deepEqual(find(home(hut({ 'socks|*': never })), 'socks'), [])
  assert.deepEqual(find(home(hut({ 'socks|*': never, 'socks|c': { ...never, pref: 'always' } })), 'socks').map((s) => s.personId), ['c'])
  const h = home(hut({ 'socks|*': never, 'belt|a': { pref: 'always', name: 'Belt', category: 'clothes' } }))
  h.prefs = { 'socks|a': { ...never, pref: 'always' }, 'belt|a': { pref: 'never', name: 'Belt', category: 'clothes' } }
  assert.deepEqual(find(h, 'socks'), [])
  assert.equal(find(h, 'belt')[0].place, 'list')
  assert.equal(find(h, 'socks', [], input({ kind: null }))[0].personId, 'a') // other trips keep the general choice
})
test('«each person» for a starter thing still follows age', () => {
  const baby = STARTER.find((s) => s.for?.join() === 'baby')!
  const h = home(hut({ [`${baby.key}|*`]: { pref: 'always', name: baby.name, category: baby.category } }))
  assert.deepEqual(find(h, baby.key), [])
})
test('each kind learns by itself, and starts with hints from what it came from', () => {
  const h = home(hut())
  const ukulele = [row('c:ukulele')]
  const two = [past(1, HUT, ukulele), past(2, HUT, ukulele)]
  const s = find(h, 'c:ukulele', two)[0]
  assert.deepEqual([s.place, reasonText(s.reason, 'cabin', 'Hut')], ['list', 'You brought this on your last 2 «Hut» trips'])
  // Plain cabin trips: only offered
  assert.deepEqual(find(h, 'c:ukulele', two, input({ kind: null })).map((x) => x.place), ['before'])
  assert.deepEqual(find(h, 'c:ukulele', [past(1, null, ukulele), past(2, null, ukulele)]).map((x) => x.place), ['before'])
  // The kind is deleted: its trips teach «Cabin»
  assert.equal(find(home(), 'c:ukulele', two, input({ kind: null }))[0].place, 'list')
})
test('their own number counts until a trip has shown how many', () => {
  const h = home(hut({ 'c:torch|': { pref: 'always', name: 'Torch', category: 'gear', qty: 4 } }))
  assert.equal(find(h, 'c:torch')[0].qty, 4)
  assert.equal(find(h, 'c:torch', [past(1, HUT, [row('c:torch', { qty: 2 })])])[0].qty, 2)
})
test('changing an answer for everyone clears the answers for single people', () => {
  const h = home(hut({ 'socks|a': { pref: 'always', name: 'Socks', category: 'clothes' }, 'socks|': { pref: 'always', name: 'Socks', category: 'clothes' } }))
  const never = { pref: 'never' as const, name: 'Socks', category: 'clothes' as const }
  assert.deepEqual(itemChange(h, HUT, 'socks', '*', never), { 'socks|a': null, 'socks|*': never })
  assert.deepEqual(itemChange(h, HUT, 'socks', null, null), { 'socks|': null })
})
test('a trip saved as a kind gives the same list again', () => {
  const h = home()
  const t = input({ kind: null })
  const rows: ItemRow[] = suggestFor(t, [], h).map((s, n) => ({
    id: String(n), person_id: s.personId, packer_id: null, item_key: s.key, name: s.name, category: s.category, qty: s.qty, rule_qty: s.ruleQty, packed: 0,
    state: s.place === 'list' ? 'list' : 'maybe', suggested: s.place, origin: s.origin, reason: null, review: null,
  }))
  for (const r of rows) if (r.item_key === 'socks' || (r.item_key === 'toothbrush' && r.person_id === 'a')) r.state = 'removed'
  const taken = rows.find((r) => r.state === 'maybe')!
  taken.state = 'list'
  rows.push({ ...fromTyped('3 torches', null), person_id: null }, fromTyped('Mug', 'a'), fromTyped('Mug', 'c'), { ...fromTyped('Lost', 'gone') })
  const items = itemsFromTrip(h, findKind(h, 'cabin')!, rows, ['a', 'c'])
  assert.equal(items['socks|*'].pref, 'never')
  assert.ok(items['c:mug|*'])
  assert.ok(!Object.keys(items).some((k) => k.endsWith('|gone')))
  const again = suggestFor(input(), [], home({ [HUT]: { name: 'Hut', base: 'cabin', items } })).filter((s) => s.place === 'list')
  const names = (l: { item_key?: string; key?: string; person_id?: string | null; personId?: string | null; qty: number }[]) => l.map((x) => `${x.item_key ?? x.key}|${x.person_id ?? x.personId ?? ''}|${x.qty}`).sort()
  assert.deepEqual(names(again), names(rows.filter((r) => r.state === 'list' && r.person_id !== 'gone')))
  assert.ok(grouped(again).some((g) => g.key === 'c:mug' && g.who.length === 2))
})
