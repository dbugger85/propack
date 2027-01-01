// The plain rules: does a starter item fit this trip, and how many (docs/build.md 3.3). Pure
import type { AgeGroup, Qty, Rule, StarterItem, TripInput } from './types.ts'

export function ruleMatches(rule: Rule, trip: TripInput): boolean {
  if (rule.types && !rule.types.includes(trip.type)) return false
  if (rule.climate && !rule.climate.includes(trip.climate)) return false
  if (rule.minNights !== undefined && trip.nights < rule.minNights) return false
  for (const k of ['flying', 'driving', 'swimming', 'abroad'] as const)
    if (rule[k] !== undefined && rule[k] !== trip[k]) return false
  return true
}

/** The best level among the matching rules, or null when none match */
export function basePlace(item: StarterItem, trip: TripInput): 'list' | 'maybe' | null {
  let best: 'maybe' | null = null
  for (const r of item.rules) {
    if (!ruleMatches(r, trip)) continue
    if ((r.level ?? 'list') === 'list') return 'list'
    best = 'maybe'
  }
  return best
}

export function fitsPerson(item: StarterItem, age: AgeGroup): boolean {
  return item.scope === 'person' && (!item.for || item.for.includes(age))
}

/** How many the plain formula gives. 0 = leave the item out */
export function ruleQty(item: StarterItem, trip: TripInput): number {
  const q: Qty = item.qty ?? { n: 1, per: 'trip' }
  const wash = trip.laundry && item.wash !== false
  const nights = wash && (q.per === 'night' || q.per === 'day') ? Math.min(trip.nights, 4) : trip.nights
  // The tiny subtraction stops 0.1 × 30 = 3.0000000000000004 from becoming 4
  const up = (x: number) => Math.ceil(x - 1e-9)
  let n: number
  if (q.per === 'night') n = up(q.n * nights) + (q.plus ?? 0)
  else if (q.per === 'day') n = up(q.n * (nights + 1)) + (q.plus ?? 0)
  else if (q.per === 'traveller') n = up(q.n * trip.people.length)
  else n = q.n
  return Math.min(n, q.max ?? 99, 99)
}
