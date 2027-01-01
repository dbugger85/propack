// What the screen shows = applyOps(server copy, changes not confirmed yet). Pure (docs/build.md 5.1)
import type { ItemRow, Op } from '../lib/types.ts'

export function applyOps(items: ItemRow[], ops: Op[]): ItemRow[] {
  if (!ops.length) return items
  const out = [...items]
  for (const op of ops) {
    const id = op.kind === 'insert' ? op.row.id : op.id
    const at = out.findIndex((i) => i.id === id)
    if (op.kind === 'insert') {
      if (at < 0) out.push(op.row)
    } else if (at >= 0) out[at] = { ...out[at], ...op.set }
  }
  return out
}
/** Puts rows from the server into the server copy: known ones replaced in place, new ones last */
export function mergeRows(items: ItemRow[], rows: ItemRow[]): ItemRow[] {
  const fresh = new Map(rows.map((r) => [r.id, r]))
  const out = items.map((i) => fresh.get(i.id) ?? i)
  const known = new Set(items.map((i) => i.id))
  return [...out, ...rows.filter((r) => !known.has(r.id))]
}
