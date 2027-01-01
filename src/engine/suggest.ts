// Makes the suggested list: the plain rules plus what past trips taught. Pure: same input, same
// output (docs/build.md 3.6). Highest first: the family's answer for this kind of trip → never → always → removed last time → learned → rules
import { good, learned, learnedQty, pairKey, pastByPair } from './learn.ts'
import { basePlace, fitsPerson } from './rules.ts'
import { CATEGORIES, type KindItem, type PastTrip, type Place, type Pref, type Reason, type StarterItem, type Suggestion, type TripInput } from './types.ts'

const RANK: Record<Place, number> = { maybe: 1, before: 2, list: 3 }

export function suggest(trip: TripInput, starter: StarterItem[], history: PastTrip[], prefs: Pref[], own: KindItem[] = []): Suggestion[] {
  const person = new Map(trip.people.map((p, i) => [p.id, i]))
  const fits = (id: string | null) => id === null || person.has(id)
  const byKey = new Map(starter.map((s) => [s.key, s]))
  const past = pastByPair(history)
  const pref = new Map(prefs.map((p) => [pairKey(p.key, p.personId), p]))

  const answers = new Map(own.map((o) => [pairKey(o.key, o.who), o]))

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
  for (const o of own) {
    if (o.pref !== 'always') continue
    const item = byKey.get(o.key)
    if (o.who !== '*') also(o.key, o.who)
    // «Each person»: a thing for babies only still goes to babies only
    else for (const p of trip.people) if (item?.scope !== 'person' || fitsPerson(item, p.ageGroup)) also(o.key, p.id)
  }

  const out: Suggestion[] = []
  for (const [k, { key, personId, base }] of pairs) {
    const mine = past.get(k) ?? []
    const answer = answers.get(k) ?? (personId === null ? undefined : answers.get(pairKey(key, '*')))
    const choice = answer ?? pref.get(k)
    if (choice?.pref === 'never') continue
    const item = byKey.get(key)
    const l = learned(mine, trip.type, trip.kind ?? trip.type)

    let place: Place | null
    let reason: Reason = { kind: 'rule' }
    if (choice) [place, reason] = ['list', { kind: answer ? 'own' : 'always' }]
    // Something typed by mistake and removed again was never wanted: not even «maybe»
    else if (l.forced) [place, reason] = base || mine.some(good) ? [l.place, l.reason] : [null, l.reason]
    else if (l.place && (!base || RANK[l.place] > RANK[base])) [place, reason] = [l.place, l.reason]
    else place = base
    if (!place) continue

    let { qty, ruleQty } = learnedQty(mine, trip, item)
    if (qty < 1) {
      if (!choice) continue
      qty = 1
      ruleQty = null
    }
    // Their own number counts until a trip has shown how many they bring
    if (answer?.qty && !mine.some((p) => p.outcome === 'P')) [qty, ruleQty] = [answer.qty, null]
    const origin = reason.kind === 'rule' ? 'rule' : 'learned'
    // The family's own wording when the suggestion comes from them
    const words = origin === 'learned' ? (answer ?? mine[0]?.rows[0] ?? choice) : undefined
    const name = words?.name ?? item?.name ?? key
    const category = words?.category ?? item?.category ?? 'other'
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
