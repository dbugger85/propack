// The only way pages read and change a trip's items. Changes are sent at once, and while the page is on
// screen it asks for news every 4 seconds. Phase 3c adds the saved queue and offline inside tripSync.ts
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { errorText } from '../lib/errors'
import { newId } from '../lib/id'
import type { ItemFields, ItemRow } from '../lib/types'
import { applyOps } from './ops'
import { createTripSync } from './tripSync'

/** Pages that use it are made anew for each trip (key={id}), or stay on one trip */
export function useTrip(tripId: string) {
  const sync = useMemo(() => createTripSync(tripId, api, errorText), [tripId])
  const { server, queue, loadError, saveError, loggedOut } = useSyncExternalStore(sync.subscribe, sync.get)
  const { people, refresh } = useAuth()

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let on = true
    async function round() {
      clearTimeout(timer)
      await sync.poll()
      clearTimeout(timer)
      const wait = sync.wait()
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
  }, [sync])

  // The login was removed or has ended: this sends the user to the login page
  useEffect(() => { if (loggedOut) void refresh() }, [loggedOut, refresh])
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
  const items = useMemo(() => applyOps(server?.items ?? [], queue), [server, queue])
  return { trip: server?.trip ?? null, items, saving: queue.length > 0, loadError, saveError, addItems, patchItem, patchMany, reload: sync.poll }
}
