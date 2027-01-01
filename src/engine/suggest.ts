// Makes the suggested list: the plain rules plus what past trips taught. Pure: same input, same
// output (docs/build.md 3.6). Highest first: never → always → removed twice in a row → learned → rules
import { learned, learnedQty, pairKey, pastByPair } from './learn.ts'
import { basePlace, fitsPerson } from './rules.ts'
import { CATEGORIES, type PastTrip, type Place, type Pref, type Reason, type StarterItem, type Suggestion, type TripInput } from './types.ts'

const RANK: Record<Place, number> = { maybe: 1, before: 2, list: 3 }

export function suggest(trip: TripInput, starter: StarterItem[], history: PastTrip[], prefs: Pref[]): Suggestion[] {
  const person = new Map(trip.people.map((p, i) => [p.id, i]))
  const fits = (id: string | null) => id === null || person.has(id)
  const byKey = new Map(starter.map((s) => [s.key, s]))
  const past = pastByPair(history)
  const pref = new Map(prefs.map((p) => [pairKey(p.key, p.personId), p]))

  // Everything that could be on the list: [thing, person]
  const pairs = new Map<string, { key: string; personId: string | null; base: 'list' | 'maybe' | null }>()
  for (const item of starter) {
    const base = basePlace(item, trip)
    if (!base) continue
    const ids: (string | null)[] =
      item.scope === 'person' ? trip.people.filter((p) => fitsPerson(item, p.ageGroup)).map((p) => p.id)
      : !item.needs || trip.people.some((p) => p.ageGroup === item.needs) ? [null] : []
    for (const personId of ids) pairs.set(pairKey(item.key, personId), { key: item.key, personId, base })
  }
  const also = (key: string, personId: string | null) => {
    const k = pairKey(key, personId)
    if (fits(personId) && !pairs.has(k)) pairs.set(k, { key, personId, base: null })
  }
  for (const list of past.values()) also(list[0].rows[0].key, list[0].rows[0].personId)
  for (const p of prefs) if (p.pref === 'always') also(p.key, p.personId)

  const out: Suggestion[] = []
  for (const [k, { key, personId, base }] of pairs) {
    const mine = past.get(k) ?? []
    const choice = pref.get(k)
    if (choice?.pref === 'never') continue
    const item = byKey.get(key)
    const l = learned(mine, trip.type)

    let place: Place | null
    let reason: Reason = { kind: 'rule' }
    if (choice) [place, reason] = ['list', { kind: 'always' }]
    else if (l.forced) [place, reason] = [l.place, l.reason]
    else if (l.place && (!base || RANK[l.place] > RANK[base])) [place, reason] = [l.place, l.reason]
    else place = base
    if (!place) continue

    let { qty, ruleQty } = learnedQty(mine, trip, item)
    if (qty < 1) {
      if (!choice) continue
      qty = 1
      ruleQty = null
    }
    const origin = reason.kind === 'rule' ? 'rule' : 'learned'
    // The family's own wording when the suggestion comes from them
    const own = origin === 'learned' ? (mine[0]?.rows[0] ?? choice) : undefined
    const name = own?.name ?? item?.name ?? key
    const category = own?.category ?? item?.category ?? 'other'
    out.push({ key, name, category, personId, qty, ruleQty, place, origin, reason })
  }
  const at = (id: string | null) => (id === null ? Infinity : person.get(id)!)
  return out.sort(
    (a, b) =>
      (a.personId === b.personId ? 0 : at(a.personId) - at(b.personId)) ||
      CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) ||
      (a.name < b.name ? -1 : a.name > b.name ? 1 : a.key < b.key ? -1 : 1),
  )
}
