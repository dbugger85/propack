// The only way pages read and change a trip's items. Everything works without internet: the phone keeps
// the trip and the changes (sync.ts). While the page is on screen it asks for news every 4 seconds
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import { useAuth } from '../lib/auth'
import { newId } from '../lib/id'
import type { ItemFields, ItemRow } from '../lib/types'
import { applyOps } from './ops'
import { useSync, useSyncState } from './SyncProvider'

/** Only inside RequireFamily */
export function useTrip(tripId: string) {
  const sync = useSync()!
  const { server, loadError } = useSyncExternalStore(sync.subscribe, () => sync.trip(tripId))
  const { queue: all } = useSyncState()
  const { people, refresh } = useAuth()

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let on = true
    async function round() {
      clearTimeout(timer)
      await sync.poll(tripId)
      clearTimeout(timer)
      const wait = sync.wait(tripId)
      if (on && wait !== null && document.visibilityState === 'visible') timer = setTimeout(() => void round(), wait)
    }
    const wake = () => {
      if (document.visibilityState === 'visible') void round()
      else clearTimeout(timer)
    }
    void round()
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('online', wake)
    return () => {
      on = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('online', wake)
    }
  }, [sync, tripId])

  // A name we have not heard of: someone was just added to the family. Asked once for each new set of names
  const unknown = [...new Set([...(server?.trip.people ?? []), ...(server?.items ?? []).flatMap((i) => [i.person_id, i.packer_id])])]
    .filter((p) => p && !people.some((x) => x.id === p)).sort().join()
  useEffect(() => { if (unknown) void refresh() }, [unknown, refresh])

  const addItems = useCallback((rows: ItemRow[]) => sync.push(rows.map((row) => ({ opId: newId(), tripId, kind: 'insert', row }))), [sync, tripId])
  const patchMany = useCallback(
    (ids: string[], set: Partial<ItemFields>) => sync.push(ids.map((id) => ({ opId: newId(), tripId, kind: 'patch', id, set }))),
    [sync, tripId],
  )
  const patchItem = useCallback((id: string, set: Partial<ItemFields>) => patchMany([id], set), [patchMany])
  const reload = useCallback(() => sync.reload(tripId), [sync, tripId])
  const queue = useMemo(() => all.filter((o) => o.tripId === tripId), [all, tripId])
  const items = useMemo(() => applyOps(server?.items ?? [], queue), [server, queue])
  return { trip: server?.trip ?? null, items, saving: queue.length > 0, loadError, addItems, patchItem, patchMany, reload, listChanged: () => sync.listChanged() }
}
