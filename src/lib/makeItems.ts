// Turns suggestions into rows for a trip
import { itemKey } from '../engine/keys.ts'
import { STARTER } from '../engine/starter.ts'
import type { Category, Suggestion, TripInput, TripType } from '../engine/types.ts'
import { nightsBetween } from './format.ts'
import { newId } from './id.ts'
import type { ItemRow, Person, TripSettings } from './types.ts'

export function tripInput(
  t: { trip_type: TripType; kind?: string | null; start_date: string; end_date: string; settings: TripSettings },
  coming: Person[],
): TripInput {
  const { climate, flying, driving, swimming, laundry, abroad } = t.settings
  return {
    type: t.trip_type, kind: t.kind, nights: nightsBetween(t.start_date, t.end_date), climate, flying, driving, swimming, laundry, abroad,
    people: coming.map((p) => ({ id: p.id, ageGroup: p.age_group })),
  }
}
export function fromSuggestion(s: Suggestion): ItemRow {
  return {
    id: newId(), person_id: s.personId, packer_id: null, item_key: s.key, name: s.name, category: s.category, qty: s.qty,
    rule_qty: s.ruleQty, packed: 0, state: s.place === 'list' ? 'list' : 'maybe', suggested: s.place, origin: s.origin,
    reason: JSON.stringify(s.reason), review: null,
  }
}
/** Something the user typed. Known names get the starter list's key and category */
export function fromTyped(name: string, personId: string | null): ItemRow {
  const clean = name.trim().replace(/\s+/g, ' ')
  const m = clean.match(/^(\d{1,2})\s*[x×]?\s+(.+)$/i)
  const qty = m ? Math.max(1, Number(m[1])) : 1
  const text = (m ? m[2] : clean).slice(0, 60)
  const key = itemKey(text, STARTER)
  const known = STARTER.find((s) => s.key === key)
  const category: Category = known?.category ?? 'other'
  return {
    id: newId(), person_id: personId, packer_id: null, item_key: key, name: text[0].toUpperCase() + text.slice(1), category, qty,
    rule_qty: null, packed: 0, state: 'list', suggested: null, origin: 'manual', reason: null, review: null,
  }
}
