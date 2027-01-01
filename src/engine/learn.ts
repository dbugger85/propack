// Learning from past trips (docs/build.md 3.4–3.7). Nothing is counted or saved: every time a list is
// made, the finished trips are read as they are now. Pure
import { ruleQty } from './rules.ts'
import type { PastItem, PastTrip, Place, Reason, StarterItem, TripInput, TripType } from './types.ts'

/** missed, brought, dropped, ignored */
export type Outcome = 'M' | 'P' | 'D' | 'I'

/** A trip teaches something when it is over and someone ticked at least one item, or it is a pasted old list */
export function countedTrips<T extends { imported: 0 | 1; end_date: string; items: { packed: 0 | 1 }[] }>(trips: T[], today: string): T[] {
  return trips.filter((t) => t.imported || (t.end_date < today && t.items.some((i) => i.packed)))
}

/** All rows for one thing and one person on one trip, boiled down to one answer, so doubles count once */
export function outcome(rows: PastItem[]): Outcome | null {
  if (rows.some((r) => r.review === 'missed')) return 'M'
  if (rows.some((r) => r.state === 'list' && r.review !== 'not_used')) return 'P'
  if (rows.some((r) => r.state === 'removed' || r.review === 'not_used')) return 'D'
  return rows.length ? 'I' : null
}

const RELATED: Partial<Record<TripType, TripType[]>> = {
  city: ['family'], family: ['city'], cabin: ['camping', 'ski'], camping: ['cabin'], ski: ['cabin'],
}

/** One thing for one person on one past trip */
export interface Past {
  type: TripType
  /** Own kind, or the same as type */
  kind: string
  outcome: Outcome
  rows: PastItem[]
}
export const pairKey = (key: string, personId: string | null) => `${key}|${personId ?? ''}`

/** Past outcomes per (thing, person), newest trip first */
export function pastByPair(history: PastTrip[]): Map<string, Past[]> {
  const out = new Map<string, Past[]>()
  const newestFirst = [...history].sort((a, b) => (a.endDate < b.endDate ? 1 : a.endDate > b.endDate ? -1 : a.id < b.id ? 1 : -1))
  for (const t of newestFirst) {
    const pairs = new Map<string, PastItem[]>()
    for (const i of t.items) {
      const k = pairKey(i.key, i.personId)
      pairs.set(k, [...(pairs.get(k) ?? []), i])
    }
    for (const [k, rows] of pairs) out.set(k, [...(out.get(k) ?? []), { type: t.type, kind: t.kind ?? t.type, outcome: outcome(rows)!, rows }])
  }
  return out
}

export interface Learned {
  /** null = nothing learned */
  place: Place | null
  reason: Reason
  /** Removed last time, or dropped on the last two similar trips: «maybe» whatever the plain rules say */
  forced: boolean
}
export const good = (p: Past) => p.outcome === 'P' || p.outcome === 'M'

export function learned(past: Past[], type: TripType, kind: string = type): Learned {
  const none: Learned = { place: null, reason: { kind: 'rule' }, forced: false }
  const same = past.filter((p) => p.kind === kind)
  const firstNot = (list: Past[], test: (p: Past) => boolean) => {
    const at = list.findIndex((p) => !test(p))
    return at < 0 ? list.length : at
  }
  const ignored = firstNot(same, (p) => p.outcome === 'I')
  const seq = same.filter((p) => p.outcome !== 'I')
  const drops = firstNot(seq, (p) => p.outcome === 'D')
  if (drops >= 2) return { place: 'maybe', reason: { kind: 'removedTwice' }, forced: true }
  // Taken off the list once is enough. «Not used» after the trip needs two: it was still worth bringing
  if (drops === 1 && seq[0].rows.some((r) => r.state === 'removed')) return { place: 'maybe', reason: { kind: 'removed' }, forced: true }

  const rest = seq.slice(drops)
  const run = rest.slice(0, firstNot(rest, good))
  if (run.some((p) => p.outcome === 'M')) return { place: 'list', reason: { kind: 'missed' }, forced: false }
  if (run.length >= 2) return { place: 'list', reason: { kind: 'brought', times: run.length }, forced: false }
  if (new Set(past.filter(good).map((p) => p.type)).size >= 3) return { place: 'list', reason: { kind: 'everywhere' }, forced: false }
  // Offered twice and never taken: stop nagging
  if (ignored >= 2) return none
  if (run.length === 1) return { place: 'before', reason: { kind: 'broughtOnce' }, forced: false }
  // An own kind and what it started from are close too
  const related = past.find((p) => good(p) && p.kind !== kind && (p.type === type || RELATED[type]?.includes(p.type)))
  if (related) return { place: 'before', reason: { kind: 'related', type: related.type }, forced: false }
  return none
}

/** The row that says how many were brought */
const broughtRow = (p: Past) => p.rows.filter((r) => r.state === 'list').sort((a, b) => b.qty - a.qty)[0]

/** How many to suggest. 0 = leave it out */
export function learnedQty(past: Past[], trip: TripInput, item: StarterItem | undefined): { qty: number; ruleQty: number | null } {
  const brought = past.filter((p) => p.outcome === 'P')
  const same = brought.filter((p) => p.kind === (trip.kind ?? trip.type))
  const newest = (same[0] ?? brought[0]) as Past | undefined
  const row = newest && broughtRow(newest)
  if (!item) return { qty: row?.qty ?? 1, ruleQty: null }
  const base = ruleQty(item, trip)
  if (base < 1) return { qty: 0, ruleQty: null }
  // The family added it themselves, with their own number
  if (row && row.ruleQty === null) return { qty: row.qty, ruleQty: base }
  const [a, b] = same.map(broughtRow).filter((r) => r.ruleQty !== null).slice(0, 2).map((r) => r.qty / r.ruleQty!)
  // Changed the same way on the last two: follow. Up or down in proportion, so it fits a shorter trip too
  if (b !== undefined && ((a < 1 && b < 1) || (a > 1 && b > 1)))
    return { qty: Math.min(99, Math.max(1, Math.ceil((base * (a + b)) / 2 - 1e-6))), ruleQty: base }
  return { qty: base, ruleQty: base }
}
