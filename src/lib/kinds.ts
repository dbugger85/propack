// Kinds of trips: the built-in ones with the family's changes, and their own
import { TRIP_TYPES, type KindItem, type Suggestion, type TripType } from '../engine/types.ts'
import { TRIP_TYPE_LABEL } from './labels.ts'
import type { Household, ItemRow, SavedKind, SavedKindItem } from './types.ts'

/** «Each person» in a kind's item list */
export const EACH = '*'
type HasKinds = Pick<Household, 'kinds'> | null | undefined

export interface Kind {
  /** A built-in type, or the uuid of an own kind */
  id: string
  name: string
  base: TripType
  own: boolean
  hidden: boolean
  removed: boolean
  /** Made or renamed by the family */
  named: boolean
}
const isBuiltIn = (id: string): id is TripType => (TRIP_TYPES as readonly string[]).includes(id)

function toKind(id: string, k: SavedKind | undefined): Kind | null {
  if (isBuiltIn(id)) return { id, name: k?.name ?? TRIP_TYPE_LABEL[id], base: id, own: false, hidden: !!k?.hidden, removed: !!k?.removed, named: !!k?.name }
  return k?.name && k.base ? { id, name: k.name, base: k.base, own: true, hidden: !!k.hidden, removed: false, named: true } : null
}
export function findKind(h: HasKinds, id: string): Kind | null {
  return toKind(id, h?.kinds?.[id])
}
/** Built-in first, then the family's own by name */
export function kindList(h: HasKinds): Kind[] {
  const own = Object.keys(h?.kinds ?? {}).filter((id) => !isBuiltIn(id)).map((id) => findKind(h, id)).filter((k) => k !== null)
  return [...TRIP_TYPES.map((t) => findKind(h, t)!), ...own.sort((a, b) => a.name.localeCompare(b.name))]
}
/** The kind of a trip. When an own kind has been deleted: what it started from */
export function kindOf(h: HasKinds, t: { trip_type: TripType; kind?: string | null }): Kind {
  return (t.kind && findKind(h, t.kind)) || findKind(h, t.trip_type)!
}
export const tripFields = (k: Kind) => ({ trip_type: k.base, kind: k.own ? k.id : null })

export function kindItems(h: HasKinds, id: string): KindItem[] {
  return Object.entries(h?.kinds?.[id]?.items ?? {}).map(([k, i]) => {
    const at = k.lastIndexOf('|')
    return { key: k.slice(0, at), who: k.slice(at + 1) || null, ...i }
  })
}

/** What to save so that one thing gets this answer for these people. Clears older answers it replaces.
 *  who: null = shared, EACH, or a person. value null = back to what the app suggests by itself */
export function itemChange(h: HasKinds, kindId: string, key: string, who: string | null, value: SavedKindItem | null): Record<string, SavedKindItem | null> {
  const out: Record<string, SavedKindItem | null> = {}
  if (who === EACH) for (const i of kindItems(h, kindId)) if (i.key === key && i.who !== null) out[`${key}|${i.who}`] = null
  out[`${key}|${who ?? ''}`] = value
  return out
}

/** A kind's own things and left-out things, read from how a trip's list ended up */
export function itemsFromTrip(h: HasKinds, from: Kind, rows: ItemRow[], coming: string[]): Record<string, SavedKindItem> {
  const out: Record<string, SavedKindItem> = { ...h?.kinds?.[from.id]?.items }
  const answers = new Map<string, Map<string | null, SavedKindItem>>()
  for (const i of rows) {
    if (i.person_id && !coming.includes(i.person_id)) continue
    const added = i.state === 'list' && i.suggested !== 'list'
    const left = i.state === 'removed' && i.suggested === 'list'
    // On the list because the family wanted it or has learned it: keep it, also before the new kind has trips of its own
    const learnt = i.state === 'list' && i.origin === 'learned'
    if (!added && !left && !learnt) continue
    const own = i.rule_qty === null && i.qty > 1 ? { qty: i.qty } : {}
    const a = answers.get(i.item_key) ?? new Map()
    answers.set(i.item_key, a)
    // Two rows for the same thing: being on the list wins
    if (left && a.get(i.person_id)?.pref === 'always') continue
    a.set(i.person_id, { pref: left ? 'never' : 'always', name: i.name, category: i.category, ...own })
  }
  for (const [key, a] of answers) {
    const people = coming.filter((p) => a.has(p))
    const first = people.length ? a.get(people[0])! : null
    const same = first && coming.length > 1 && people.length === coming.length && people.every((p) => JSON.stringify(a.get(p)) === JSON.stringify(first))
    if (same) {
      for (const k of Object.keys(out)) if (k.startsWith(`${key}|`) && k !== `${key}|`) delete out[k]
      out[`${key}|${EACH}`] = first
    } else for (const p of people) out[`${key}|${p}`] = a.get(p)!
    if (a.has(null)) out[`${key}|`] = a.get(null)!
  }
  return out
}

/** One line per thing in the editor, with everyone it is for */
export interface Group {
  key: string
  shared: boolean
  name: string
  who: string[]
  first: Suggestion
}
export function grouped(list: Suggestion[]): Group[] {
  const out = new Map<string, Group>()
  for (const s of list) {
    const id = `${s.key}|${s.personId === null}`
    const g = out.get(id) ?? { key: s.key, shared: s.personId === null, name: s.name, who: [], first: s }
    if (s.personId) g.who.push(s.personId)
    out.set(id, g)
  }
  return [...out.values()]
}
