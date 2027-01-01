import assert from 'node:assert/strict'
import { test } from 'node:test'
import { itemKey, normalise } from '../src/engine/keys.ts'
import { suggest } from '../src/engine/suggest.ts'
import { countedTrips } from '../src/engine/learn.ts'
import { reasonText } from '../src/engine/reasons.ts'
import { parsePastedList } from '../src/engine/parse.ts'
import type { PastItem, PastTrip, Pref, StarterItem, TripInput, TripType } from '../src/engine/types.ts'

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

// ---------- learning. The numbers follow docs/build.md 3.8
type Row = Partial<PastItem> & { key: string }
const row = (r: Row): PastItem => ({ personId: null, name: r.key.replace('c:', ''), category: 'other', qty: 1, ruleQty: null, state: 'list', review: null, ...r })
/** Past trips, oldest first */
const trips = (...list: [TripType, ...Row[]][]): PastTrip[] =>
  list.map(([type, ...rows], i) => ({ id: `t${i}`, type, endDate: `2026-01-${10 + i}`, items: rows.map(row) }))
const find = (history: PastTrip[], key: string, who: string | null, over: Partial<TripInput> = {}, prefs: Pref[] = []) =>
  suggest(trip(over), S, history, prefs).find((s) => s.key === key && s.personId === who)
const brief = (s: ReturnType<typeof find>) => s && [s.place, s.reason.kind]
const warm: Row = { key: 'c:hand warmers', personId: 'A' }
const helmet: Row = { key: 'ski-helmet', personId: 'C', ruleQty: 1 }
const gone = { state: 'removed' as const }
const ignored = { state: 'maybe' as const }

test('5: added once → offered again, to that person only', () => {
  const h = trips(['ski', warm])
  assert.deepEqual(brief(find(h, warm.key, 'A')), ['before', 'broughtOnce'])
  for (const p of ['B', 'C', 'D', null]) assert.equal(find(h, warm.key, p), undefined)
})
test('6: brought twice → on the list', () => {
  const s = find(trips(['ski', warm], ['ski', warm]), warm.key, 'A')!
  assert.deepEqual([s.place, s.reason, s.origin, s.name], ['list', { kind: 'brought', times: 2 }, 'learned', 'hand warmers'])
})
test('7: offered twice and never taken → not offered any more', () => {
  assert.equal(find(trips(['ski', warm], ['ski', { ...warm, ...ignored }], ['ski', { ...warm, ...ignored }]), warm.key, 'A'), undefined)
  assert.deepEqual(brief(find(trips(['ski', warm], ['ski', { ...warm, ...ignored }]), warm.key, 'A')), ['before', 'broughtOnce'])
})
test('removed once → maybe the next time, until it is brought again', () => {
  const r = { ...helmet, ...gone }
  assert.deepEqual(brief(find(trips(['ski', r]), 'ski-helmet', 'C')), ['maybe', 'removed'])
  assert.deepEqual(brief(find(trips(['ski', r]), 'ski-helmet', 'D')), ['list', 'rule'])
  assert.deepEqual(brief(find(trips(['ski', r], ['ski', { ...helmet, ...ignored }]), 'ski-helmet', 'C')), ['maybe', 'removed'])
  assert.deepEqual(brief(find(trips(['ski', r], ['ski', helmet]), 'ski-helmet', 'C')), ['list', 'rule'])
  // Also after having brought it many times
  assert.deepEqual(brief(find(trips(['ski', warm], ['ski', warm], ['ski', { ...warm, ...gone }]), warm.key, 'A')), ['maybe', 'removed'])
  // Typed by mistake and removed: gone
  assert.equal(find(trips(['ski', { ...warm, ...gone }]), warm.key, 'A'), undefined)
  assert.equal(find(trips(['ski', { ...warm, ...gone }], ['ski', { ...warm, ...gone }]), warm.key, 'A'), undefined)
})
test('8–10: not used once stays, twice → maybe, taken back → list', () => {
  const off: Row = { ...helmet, review: 'not_used' }
  assert.deepEqual(brief(find(trips(['ski', off]), 'ski-helmet', 'C')), ['list', 'rule'])
  const twice: [TripType, ...Row[]][] = [['ski', off], ['ski', off]]
  assert.deepEqual(brief(find(trips(...twice), 'ski-helmet', 'C')), ['maybe', 'removedTwice'])
  assert.deepEqual(brief(find(trips(...twice), 'ski-helmet', 'D')), ['list', 'rule'])
  assert.deepEqual(brief(find(trips(...twice, ['ski', helmet]), 'ski-helmet', 'C')), ['list', 'rule'])
})
test('«not used» counts like removed', () => {
  const off = { ...helmet, review: 'not_used' as const }
  assert.deepEqual(brief(find(trips(['ski', off], ['ski', { ...helmet, ...gone }]), 'ski-helmet', 'C')), ['maybe', 'removedTwice'])
})
test('11–12: missed → list, until not used twice', () => {
  const m: Row = { key: 'c:lip balm', review: 'missed' }
  const off: Row = { key: 'c:lip balm', review: 'not_used' }
  assert.deepEqual(brief(find(trips(['ski', m]), 'c:lip balm', null)), ['list', 'missed'])
  assert.deepEqual(brief(find(trips(['ski', m], ['ski', off]), 'c:lip balm', null)), ['list', 'missed'])
  assert.deepEqual(brief(find(trips(['ski', m], ['ski', off], ['ski', off]), 'c:lip balm', null)), ['maybe', 'removedTwice'])
})
test('13: other trip types get nothing, related ones a hint', () => {
  const h = trips(['ski', warm], ['ski', warm])
  assert.equal(find(h, warm.key, 'A', { type: 'beach' }), undefined)
  assert.deepEqual(find(h, warm.key, 'A', { type: 'cabin' })!.reason, { kind: 'related', type: 'ski' })
})
test('14–15: three kinds of trip → everywhere, unless removed twice', () => {
  const r: Row = { key: 'c:e-reader', personId: 'A' }
  const h: [TripType, ...Row[]][] = [['beach', r], ['city', r], ['cabin', r]]
  assert.deepEqual(brief(find(trips(...h), r.key, 'A')), ['list', 'everywhere'])
  assert.deepEqual(brief(find(trips(...h, ['ski', { ...r, ...gone }], ['ski', { ...r, ...gone }]), r.key, 'A')), ['maybe', 'removedTwice'])
})
test('16: never and always win over everything', () => {
  const prefs: Pref[] = [
    { key: 'ski-helmet', personId: 'C', pref: 'never', name: 'Ski helmet', category: 'gear' },
    { key: 'c:teddy', personId: 'C', pref: 'always', name: 'Teddy', category: 'sleep' },
  ]
  assert.equal(find([], 'ski-helmet', 'C', {}, prefs), undefined)
  assert.ok(find([], 'ski-helmet', 'D', {}, prefs))
  const off: Row = { key: 'c:teddy', personId: 'C', ...gone }
  for (const h of [[], trips(['ski', off], ['ski', off])]) assert.deepEqual(brief(find(h, 'c:teddy', 'C', {}, prefs)), ['list', 'always'])
  assert.equal(find([], 'c:teddy', 'C', {}, prefs)!.name, 'Teddy')
  assert.equal(find([], 'c:teddy', 'C', { people: family.slice(0, 2) }, prefs), undefined)
})
test('17–19: numbers follow when changed the same way twice', () => {
  const t = (qty: number): Row => ({ key: 't-shirt', personId: 'A', qty, ruleQty: 7 })
  const ask = (nights: number, ...q: number[]) => {
    const s = find(trips(...q.map((n): [TripType, Row] => ['ski', t(n)])), 't-shirt', 'A', { nights })!
    return [s.qty, s.ruleQty]
  }
  assert.deepEqual(ask(7, 5), [7, 7])
  assert.deepEqual(ask(7, 5, 5), [5, 7])
  assert.deepEqual(ask(3, 5, 5), [3, 3])
  assert.deepEqual(ask(7, 5, 5, 5), [5, 7])
  assert.deepEqual(ask(7, 5, 8), [7, 7])
  assert.deepEqual(ask(7, 9, 9), [9, 7])
})
test('own items keep the number used last', () => {
  assert.equal(find(trips(['ski', { ...warm, qty: 4 }], ['ski', { ...warm, qty: 2 }]), warm.key, 'A')!.qty, 2)
})
test('20: doubles on one trip count once', () => {
  assert.deepEqual(brief(find(trips(['ski', warm, { ...warm, ...gone }, warm]), warm.key, 'A')), ['before', 'broughtOnce'])
})
test('21: trips nobody packed for, and trips not over, teach nothing', () => {
  const t = (imported: 0 | 1, end_date: string, packed: 0 | 1) => ({ imported, end_date, items: [{ packed }] })
  const list = [t(0, '2026-12-31', 0), t(0, '2027-01-01', 1), t(0, '2026-12-31', 1), t(1, '2027-01-01', 0)]
  assert.deepEqual(countedTrips(list, '2027-01-01'), [list[2], list[3]])
})
test('22, 24: shared things, and people who stay home', () => {
  assert.deepEqual(brief(find(trips(['beach', { key: 'c:snorkel' }]), 'c:snorkel', null, { type: 'beach' })), ['before', 'broughtOnce'])
  assert.equal(find(trips(['ski', { ...warm, personId: 'D' }]), warm.key, 'D', { people: family.slice(0, 3) }), undefined)
})
test('something from «Maybe» that was brought once moves up to «before»', () => {
  const h = trips(['cabin', { key: 'board-games', ruleQty: 1 }])
  assert.deepEqual(brief(find(h, 'board-games', null, { type: 'cabin' })), ['before', 'broughtOnce'])
})
test('a day trip still leaves out things with the number 0', () => {
  const t: Row = { key: 't-shirt', personId: 'A', qty: 3, ruleQty: 3 }
  assert.equal(find(trips(['ski', t], ['ski', t]), 't-shirt', 'A', { nights: 0 }), undefined)
})
test('the order of past trips does not matter', () => {
  const h = trips(['ski', { ...helmet, ...gone }], ['ski', { ...helmet, ...gone }], ['ski', helmet])
  assert.deepEqual(suggest(trip(), S, h, []), suggest(trip(), S, [...h].reverse(), []))
})
test('reasons read well', () => {
  assert.equal(reasonText({ kind: 'brought', times: 2 }, 'ski'), 'You brought this on your last 2 ski trips')
  assert.equal(reasonText({ kind: 'related', type: 'family' }, 'city'), 'You brought this on a family visit')
  assert.equal(reasonText({ kind: 'rule' }, 'ski'), '')
})
test('a pasted list: bullets, ticks, numbers, headings, doubles', () => {
  const text = `Clothes:\n- 3 x socks\n* T-shirts x5\n• Snorkel.\n☐ sun cream\n- [x] Hat\n[ ] Book (2)\n1. Towel\n2) Ball\n\n---\n123\nsocks\n4xshorts\nX-ray glasses\n${'a'.repeat(80)}`
  assert.deepEqual(parsePastedList(text).map((i) => `${i.qty} ${i.name}`), [
    '3 Socks', '5 T-shirts', '1 Snorkel', '1 Sun cream', '1 Hat', '2 Book', '1 Towel', '1 Ball', '4 Shorts', '1 X-ray glasses', `1 A${'a'.repeat(59)}`,
  ])
  assert.deepEqual(parsePastedList('\n \n'), [])
})
