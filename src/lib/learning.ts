// Puts the server's past trips and choices into the shape the suggestion rules want
import { countedTrips } from '../engine/learn.ts'
import { STARTER } from '../engine/starter.ts'
import { suggest } from '../engine/suggest.ts'
import type { PastTrip, Pref, Suggestion, TripInput } from '../engine/types.ts'
import { today } from './format.ts'
import { findKind, kindItems } from './kinds.ts'
import type { HistoryTrip, Household } from './types.ts'

export function toHistory(trips: HistoryTrip[], now: string, household?: Household): PastTrip[] {
  return countedTrips(trips, now).map((t) => ({
    id: t.id, type: t.trip_type, endDate: t.end_date,
    // A deleted kind of trip counts as what it started from
    kind: t.kind && findKind(household, t.kind) ? t.kind : null,
    items: t.items.map((i) => ({
      key: i.item_key, personId: i.person_id, name: i.name, category: i.category, qty: i.qty, ruleQty: i.rule_qty, state: i.state, review: i.review,
    })),
  }))
}
export function toPrefs(prefs: Household['prefs']): Pref[] {
  return Object.entries(prefs).map(([k, p]) => {
    const at = k.lastIndexOf('|')
    return { key: k.slice(0, at), personId: k.slice(at + 1) || null, ...p }
  })
}
/** The list for a trip, from the starter list, past trips and the family's choices. skip: the trip itself */
export function suggestFor(trip: TripInput, past: HistoryTrip[], household: Household, skip = ''): Suggestion[] {
  return suggest(trip, STARTER, toHistory(past.filter((t) => t.id !== skip), today(), household), toPrefs(household.prefs), kindItems(household, trip.kind ?? trip.type))
}
