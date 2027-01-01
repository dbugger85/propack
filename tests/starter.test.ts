import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normalise } from '../src/engine/keys.ts'
import { basePlace } from '../src/engine/rules.ts'
import { STARTER } from '../src/engine/starter.ts'
import { suggest } from '../src/engine/suggest.ts'
import { CATEGORIES, CLIMATES, TRIP_TYPES, type AgeGroup, type TripInput } from '../src/engine/types.ts'

const people = (...ages: AgeGroup[]) => ages.map((ageGroup, i) => ({ id: `${ageGroup}${i}`, ageGroup }))
const trip = (over: Partial<TripInput>): TripInput => ({
  type: 'city', nights: 2, climate: 'mild', flying: false, driving: false, swimming: false, laundry: false, abroad: false,
  people: people('adult', 'adult', 'child', 'child'), ...over,
})
export const SAMPLES: Record<string, TripInput> = {
  'ski weekend, 4 people': trip({ type: 'ski', climate: 'cold', driving: true }),
  'beach week flying abroad, 4 people': trip({ type: 'beach', nights: 7, climate: 'warm', flying: true, abroad: true, swimming: true }),
  'city weekend, 2 adults': trip({ flying: true, abroad: true, people: people('adult', 'adult') }),
  'camping 2 nights with a baby': trip({ type: 'camping', driving: true, people: people('adult', 'adult', 'baby') }),
  'winter cabin, 4 people': trip({ type: 'cabin', climate: 'cold', driving: true }),
  'tournament, 1 night': trip({ type: 'tournament', nights: 1, driving: true }),
  'visiting family for 4 nights': trip({ type: 'family', nights: 4, driving: true }),
}

test('keys and names are unique and well formed', () => {
  const keys = STARTER.map((s) => s.key)
  assert.equal(new Set(keys).size, keys.length)
  for (const s of STARTER) {
    assert.match(s.key, /^[a-z0-9]+(-[a-z0-9]+)*$/)
    assert.ok(CATEGORIES.includes(s.category))
    assert.ok(s.name.length <= 40 && s.rules.length > 0, s.key)
  }
  // A name or alias may point at one item only
  const seen = new Map<string, string>()
  for (const s of STARTER)
    for (const n of new Set([s.name, ...(s.aliases ?? [])].map(normalise))) {
      assert.ok(!seen.has(n), `«${n}» is both ${seen.get(n)} and ${s.key}`)
      seen.set(n, s.key)
    }
})
test('every item can be suggested on some trip', () => {
  const yes = [true, false]
  const trips: TripInput[] = []
  for (const type of TRIP_TYPES) for (const climate of CLIMATES) for (const flying of yes) for (const driving of yes) for (const swimming of yes) for (const abroad of yes)
    trips.push(trip({ type, climate, flying, driving, swimming, abroad, nights: 7 }))
  for (const s of STARTER) assert.ok(trips.some((t) => basePlace(s, t)), s.key)
})
for (const [name, t] of Object.entries(SAMPLES))
  test(`length: ${name}`, () => {
    const r = suggest(t, STARTER, [], [])
    const count = (id: string | null, place: string) => r.filter((s) => s.personId === id && s.place === place).length
    const lengths = [...t.people.map((p) => p.id), null].map((id) => `${id ?? 'shared'} ${count(id, 'list')}+${count(id, 'maybe')}`).join(', ')
    console.log(`${name}: ${lengths}`)
    for (const p of t.people) assert.ok(count(p.id, 'list') >= 8 && count(p.id, 'list') <= 20, lengths)
    assert.ok(count(null, 'list') <= 25, lengths)
  })
