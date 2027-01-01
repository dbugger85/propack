import { api } from '../lib/api'
import { newId } from '../lib/id'
import type { ItemRow } from '../lib/types'

/** Adds many items straight away (needs internet), 50 at a time */
export async function sendItems(tripId: string, rows: ItemRow[]): Promise<void> {
  for (let i = 0; i < rows.length; i += 50)
    await api.ops(tripId, rows.slice(i, i + 50).map((row) => ({ opId: newId(), tripId, kind: 'insert', row })))
}
