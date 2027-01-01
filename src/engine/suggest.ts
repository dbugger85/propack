// Makes the suggested list. Pure: same input, same output (docs/build.md 3).
// Phase 1: the plain rules only. Phase 2 adds learning from `history` and `prefs`
import { basePlace, fitsPerson, ruleQty } from './rules.ts'
import { CATEGORIES, type PastTrip, type Pref, type StarterItem, type Suggestion, type TripInput } from './types.ts'

export function suggest(trip: TripInput, starter: StarterItem[], _history: PastTrip[], _prefs: Pref[]): Suggestion[] {
  const out: Suggestion[] = []
  for (const item of starter) {
    const place = basePlace(item, trip)
    if (!place) continue
    const qty = ruleQty(item, trip)
    if (qty < 1) continue
    const add = (personId: string | null) =>
      out.push({
        key: item.key, name: item.name, category: item.category, personId,
        qty, ruleQty: qty, place, origin: 'rule', reason: { kind: 'rule' },
      })
    if (item.scope === 'shared') {
      if (!item.needs || trip.people.some((p) => p.ageGroup === item.needs)) add(null)
    } else for (const p of trip.people) if (fitsPerson(item, p.ageGroup)) add(p.id)
  }
  const person = new Map(trip.people.map((p, i) => [p.id, i]))
  const at = (id: string | null) => (id === null ? Infinity : person.get(id)!)
  return out.sort(
    (a, b) =>
      (a.personId === b.personId ? 0 : at(a.personId) - at(b.personId)) ||
      CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) ||
      (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
  )
}
