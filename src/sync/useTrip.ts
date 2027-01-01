// The only way pages read and change a trip's items. Phase 1: changes wait in memory and are sent at
// once. Phase 3 replaces the inside (saved queue, live updates, offline); the pages stay as they are
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, ApiError } from '../lib/api'
import { errorText } from '../lib/errors'
import { newId } from '../lib/id'
import type { ItemFields, ItemRow, Op, TripData } from '../lib/types'
import { applyOps, mergeRows } from './ops'

export function useTrip(tripId: string) {
  const [server, setServer] = useState<TripData | null>(null)
  const [queue, setQueue] = useState<Op[]>([])
  const [loadError, setLoadError] = useState<'gone' | 'offline' | null>(null)
  const [saveError, setSaveError] = useState('')
  const waiting = useRef<Op[]>([])
  const sending = useRef(false)

  const load = useCallback(async () => {
    try {
      setServer(await api.trip(tripId))
      setLoadError(null)
    } catch (e) {
      setLoadError(e instanceof ApiError && e.status === 404 ? 'gone' : 'offline')
    }
  }, [tripId])
  useEffect(() => void load(), [load])

  const flush = useCallback(async () => {
    if (sending.current) return
    sending.current = true
    while (waiting.current.length) {
      const batch = waiting.current.slice(0, 50)
      try {
        const r = await api.ops(tripId, batch)
        setServer((s) => s && { ...s, rev: r.rev, items: mergeRows(s.items, r.items) })
        if (r.rejected.length + r.missing.length) setSaveError('A change could not be saved')
      } catch (e) {
        setSaveError(e instanceof ApiError && e.status === 0 ? 'Not saved. Check the internet and try again' : errorText(e))
      }
      waiting.current = waiting.current.slice(batch.length)
      setQueue(waiting.current)
    }
    sending.current = false
  }, [tripId])

  const push = useCallback(
    (ops: Op[]) => {
      setSaveError('')
      waiting.current = [...waiting.current, ...ops]
      setQueue(waiting.current)
      void flush()
    },
    [flush],
  )
  const addItems = useCallback(
    (rows: ItemRow[]) => push(rows.map((row) => ({ opId: newId(), tripId, kind: 'insert', row }))),
    [push, tripId],
  )
  const patchItem = useCallback(
    (id: string, set: Partial<ItemFields>) => push([{ opId: newId(), tripId, kind: 'patch', id, set }]),
    [push, tripId],
  )
  const patchMany = useCallback(
    (ids: string[], set: Partial<ItemFields>) => push(ids.map((id) => ({ opId: newId(), tripId, kind: 'patch', id, set }))),
    [push, tripId],
  )
  const items = useMemo(() => applyOps(server?.items ?? [], queue), [server, queue])
  return {
    trip: server?.trip ?? null, items, saving: queue.length > 0, loadError, saveError, clearSaveError: () => setSaveError(''),
    addItems, patchItem, patchMany, reload: load,
  }
}
