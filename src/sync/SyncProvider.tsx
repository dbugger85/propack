import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { savedFor } from '../lib/saved'
import { createSync, type Sync, type SyncState } from './sync'

const SyncContext = createContext<Sync | null>(null)
const NOTHING: SyncState = { queue: [], offline: false, loggedOut: false, lost: 0, notStored: false }

/** Sends what is waiting, whichever page is open. One for each user and family */
export function SyncProvider({ children }: { children: ReactNode }) {
  const { email, household, status, refresh } = useAuth()
  const family = household?.id
  const sync = useMemo(
    () => email && family
      ? createSync({
          saved: savedFor(email), api,
          later: (run, ms) => { const t = setTimeout(run, ms); return () => clearTimeout(t) },
          // Not in every browser, and not over plain http. Two tabs sending the same thing is harmless
          alone: (run) => navigator.locks
            ? navigator.locks.request('propack-send', { ifAvailable: true }, async (lock) => { if (lock) await run(); return !!lock })
            : run().then(() => true),
        })
      : null,
    [email, family],
  )
  useEffect(() => {
    if (!sync) return
    sync.start(false)
    const send = () => void sync.flush()
    const other = (e: StorageEvent) => sync.otherTab(e.key)
    // Also when the page is being hidden: the phone goes in the pocket right after the last tick
    document.addEventListener('visibilitychange', send)
    window.addEventListener('online', send)
    window.addEventListener('storage', other)
    return () => {
      sync.stop()
      document.removeEventListener('visibilitychange', send)
      window.removeEventListener('online', send)
      window.removeEventListener('storage', other)
    }
  }, [sync])
  useEffect(() => { if (status === 'in') sync?.start(true) }, [sync, status])

  // The login was removed or has ended: this sends the user to the login page
  const loggedOut = useSyncExternalStore(sync?.subscribe ?? never, () => sync?.get().loggedOut ?? false)
  useEffect(() => { if (loggedOut) void refresh() }, [loggedOut, refresh])
  return <SyncContext.Provider value={sync}>{children}</SyncContext.Provider>
}
const never = () => () => {}

/** null when nobody is logged in */
// oxlint-disable-next-line react/only-export-components
export const useSync = () => useContext(SyncContext)
// oxlint-disable-next-line react/only-export-components
export function useSyncState(): SyncState {
  const sync = useSync()
  return useSyncExternalStore(sync?.subscribe ?? never, () => sync?.get() ?? NOTHING)
}
