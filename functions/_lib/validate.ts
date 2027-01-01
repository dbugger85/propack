// Checks everything a phone sends. Pure, so the tests use it directly
import { AGE_GROUPS, CATEGORIES, CLIMATES, TRIP_TYPES } from '../../src/engine/types.ts'
import type { ItemFields, ItemRow, Place, SavedPref, Trip, TripSettings } from '../../src/lib/types.ts'
import { bad } from './http.ts'

type Obj = Record<string, unknown>
export const MAX_ITEMS = 1000

export function obj(v: unknown): Obj {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw bad()
  return v as Obj
}
export function text(v: unknown, max: number, code = 'BAD_REQUEST'): string {
  if (typeof v !== 'string') throw bad(code)
  // oxlint-disable-next-line no-control-regex
  const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!s || s.length > max) throw bad(code)
  return s
}
export function id(v: unknown): string {
  if (typeof v !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v)) throw bad()
  return v
}
export function oneOf<T extends string>(v: unknown, allowed: readonly T[]): T {
  if (typeof v !== 'string' || !(allowed as readonly string[]).includes(v)) throw bad()
  return v as T
}
function int(v: unknown, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw bad()
  return v
}
function bool(v: unknown): boolean {
  if (typeof v !== 'boolean') throw bad()
  return v
}
function orNull<T>(v: unknown, check: (v: unknown) => T): T | null {
  return v === null ? null : check(v)
}

export function email(v: unknown): string {
  if (typeof v !== 'string') throw bad('INVALID_EMAIL')
  const s = v.trim().toLowerCase()
  if (s.length > 200 || !/^[^\s@<>",;:()[\]\\]+@[^\s@<>",;:()[\]\\]+\.[^\s@<>",;:()[\]\\]{2,}$/.test(s)) throw bad('INVALID_EMAIL')
  return s
}
export const personName = (v: unknown) => text(v, 40, 'INVALID_NAME')
export const tripName = (v: unknown) => text(v, 60, 'INVALID_NAME')
export const ageGroup = (v: unknown) => oneOf(v, AGE_GROUPS)
export const sort = (v: unknown) => int(v, 0, 1000)

export function date(v: unknown): string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw bad('INVALID_DATES')
  const d = new Date(`${v}T00:00:00Z`)
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) throw bad('INVALID_DATES')
  return v
}
export function dates(start: string, end: string): void {
  const nights = (Date.parse(end) - Date.parse(start)) / 86_400_000
  if (nights < 0 || nights > 366) throw bad('INVALID_DATES')
}

function place(v: unknown): Place {
  const o = obj(v)
  const within = (n: unknown, max: number) => {
    if (typeof n !== 'number' || !(Math.abs(n) <= max)) throw bad()
    return Math.round(n * 100) / 100
  }
  return { lat: within(o.lat, 90), lon: within(o.lon, 180) }
}
export function settings(v: unknown): TripSettings {
  const o = obj(v)
  const destination = o.destination === '' || o.destination === undefined ? '' : text(o.destination, 80)
  return {
    climate: oneOf(o.climate, CLIMATES),
    flying: bool(o.flying),
    driving: bool(o.driving),
    swimming: bool(o.swimming),
    laundry: bool(o.laundry),
    abroad: bool(o.abroad),
    destination,
    place: orNull(o.place ?? null, place),
  }
}
/** «Always bring» / «Never suggest» for one thing and one person (null = shared). pref null takes it away */
export function pref(v: unknown, family: Set<string>): { key: string; value: SavedPref | null } {
  const o = obj(v)
  const person = orNull(o.personId, familyPerson(family))
  return {
    key: `${text(o.key, 70)}|${person ?? ''}`,
    value: o.pref === null ? null
      : { pref: oneOf(o.pref, ['always', 'never'] as const), name: text(o.name, 60, 'INVALID_NAME'), category: oneOf(o.category, CATEGORIES) },
  }
}
/** A change to a kind of trip (src/lib/types.ts, SavedKind). whole: enough to make an own kind */
export function kind(v: unknown, family: Set<string>): { id: string; set: Obj | null; whole: boolean } {
  const o = obj(v)
  const builtIn = (TRIP_TYPES as readonly unknown[]).includes(o.id)
  const kindId = builtIn ? (o.id as string) : id(o.id)
  if (o.set === null) return { id: kindId, set: null, whole: false }
  const s = obj(o.set)
  const set: Obj = {}
  // Only a built-in kind can go back to its first name
  if (s.name !== undefined) set.name = s.name === null && builtIn ? null : text(s.name, 40, 'INVALID_NAME')
  if (s.base !== undefined) {
    if (builtIn) throw bad()
    set.base = oneOf(s.base, TRIP_TYPES)
  }
  if (s.hidden !== undefined) set.hidden = bool(s.hidden ?? false) || null
  if (s.removed !== undefined) {
    if (!builtIn) throw bad()
    set.removed = bool(s.removed ?? false) || null
  }
  if (s.items !== undefined) {
    const all = Object.entries(obj(s.items))
    if (all.length > 500) throw bad()
    set.items = Object.fromEntries(all.map(([k, item]) => {
      const at = k.lastIndexOf('|')
      const who = k.slice(at + 1)
      if (at < 1 || (who && who !== '*' && item !== null && !family.has(who)) || who.length > 36) throw bad()
      const key = `${text(k.slice(0, at), 70)}|${who}`
      if (item === null) return [key, null]
      const i = obj(item)
      return [key, {
        pref: oneOf(i.pref, ['always', 'never'] as const), name: text(i.name, 60, 'INVALID_NAME'), category: oneOf(i.category, CATEGORIES),
        // null, not left out: the change is merged into what is there, and an old number must go
        qty: i.qty === undefined ? null : int(i.qty, 1, 99),
      }]
    }))
  }
  if (!Object.keys(set).length) throw bad()
  return { id: kindId, set, whole: builtIn || (!!set.name && !!set.base) }
}
/** Ids of people coming: at least one, all from the caller's family */
export function travellers(v: unknown, family: Set<string>): string[] {
  if (!Array.isArray(v) || v.length < 1 || v.length > 50) throw bad()
  const ids = [...new Set(v.map(id))]
  if (ids.some((p) => !family.has(p))) throw bad()
  return ids
}
export function trip(v: unknown, family: Set<string>): Trip {
  const o = obj(v)
  const start = date(o.start_date)
  const end = date(o.end_date)
  dates(start, end)
  return {
    id: id(o.id),
    name: tripName(o.name),
    trip_type: oneOf(o.trip_type, TRIP_TYPES),
    kind: orNull(o.kind ?? null, id),
    start_date: start,
    end_date: end,
    settings: settings(o.settings),
    people: travellers(o.people, family),
    imported: o.imported === undefined ? 0 : bool(o.imported) ? 1 : 0,
    reviewed_at: null,
  }
}

const familyPerson = (family: Set<string>) => (v: unknown) => {
  const p = id(v)
  if (!family.has(p)) throw bad()
  return p
}
const fieldChecks: { [K in keyof ItemFields]: (v: unknown, family: Set<string>) => ItemFields[K] } = {
  person_id: (v, f) => orNull(v, familyPerson(f)),
  packer_id: (v, f) => orNull(v, familyPerson(f)),
  name: (v) => text(v, 60, 'INVALID_NAME'),
  category: (v) => oneOf(v, CATEGORIES),
  qty: (v) => int(v, 1, 99),
  packed: (v) => int(v, 0, 1) as 0 | 1,
  state: (v) => oneOf(v, ['list', 'maybe', 'removed'] as const),
  review: (v) => orNull(v, (x) => oneOf(x, ['not_used', 'missed'] as const)),
}
export const ITEM_FIELDS = Object.keys(fieldChecks) as (keyof ItemFields)[]

/** Only changeable fields, at least one; anything else is refused */
export function itemPatch(v: unknown, family: Set<string>): Partial<ItemFields> {
  const o = obj(v)
  const keys = Object.keys(o)
  if (!keys.length) throw bad()
  const out: Obj = {}
  for (const k of keys) {
    if (!Object.hasOwn(fieldChecks, k)) throw bad()
    out[k] = fieldChecks[k as keyof ItemFields](o[k], family)
  }
  return out as Partial<ItemFields>
}
export function itemRow(v: unknown, family: Set<string>): ItemRow {
  const o = obj(v)
  const fields: Obj = {}
  for (const k of ITEM_FIELDS) fields[k] = fieldChecks[k](o[k], family)
  const reason = orNull(o.reason ?? null, (r) => {
    if (typeof r !== 'string' || r.length > 200) throw bad()
    try {
      obj(JSON.parse(r))
    } catch {
      throw bad()
    }
    return r
  })
  return {
    ...(fields as unknown as ItemFields),
    id: id(o.id),
    item_key: text(o.item_key, 70),
    rule_qty: orNull(o.rule_qty ?? null, (q) => int(q, 1, 99)),
    suggested: orNull(o.suggested ?? null, (s) => oneOf(s, ['list', 'before', 'maybe'] as const)),
    origin: oneOf(o.origin, ['rule', 'learned', 'manual', 'import', 'review'] as const),
    reason,
  }
}
export function itemRows(v: unknown, family: Set<string>): ItemRow[] {
  if (!Array.isArray(v) || v.length > MAX_ITEMS) throw bad()
  return v.map((r) => itemRow(r, family))
}
