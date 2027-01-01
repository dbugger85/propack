import { useSyncExternalStore } from 'react'
import { useSync, useSyncState } from '../sync/SyncProvider'
import { Notice } from './ui'

const changes = (n: number) => `${n} ${n === 1 ? 'change' : 'changes'}`

/** One small line about saving. Its place is always kept, so the list does not jump under a finger */
export function SyncLine() {
  const sync = useSync()
  const { queue, offline, lost, notStored } = useSyncState()
  const n = queue.length
  return (
    <>
      <p role="status" className="min-h-5 text-sm text-muted">
        {offline && (n ? `Offline · ${changes(n)} waiting` : 'Offline · showing the list saved on this phone')}
      </p>
      {notStored && n > 0 && <Notice>This phone cannot store your changes. Keep the app open until you are online</Notice>}
      {lost > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-red-50 px-3 text-sm text-red-800 ring-1 ring-red-200">
          <span>{changes(lost)} could not be saved</span>
          <button type="button" className="min-h-11 px-2 font-semibold underline" onClick={() => sync?.forgetLost()}>OK</button>
        </div>
      )}
    </>
  )
}

const watch = (l: () => void) => {
  window.addEventListener('online', l)
  window.addEventListener('offline', l)
  return () => { window.removeEventListener('online', l); window.removeEventListener('offline', l) }
}
/** On pages where everything needs internet */
export function OfflineNote() {
  const online = useSyncExternalStore(watch, () => navigator.onLine)
  return online ? null : <Notice>You are offline. Changes on this page need internet</Notice>
}
