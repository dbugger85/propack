// One open trip: the server copy, our changes on their way, and «anything new?» (docs/build.md 5.3–5.5).
// No browser and no React in here, so the tests can drive it with a fake server
import type { Op, OpsResult, TripData } from '../lib/types.ts'
import { mergeRows } from './ops.ts'

export interface SyncApi {
  /** Only { rev } when nothing is newer than the rev we have */
  trip: (id: string, rev?: number) => Promise<TripData | { rev: number }>
  ops: (id: string, ops: Op[]) => Promise<OpsResult>
}
export interface SyncState {
  server: TripData | null
  /** Not confirmed by the server yet, oldest first */
  queue: Op[]
  loadError: 'gone' | 'offline' | null
  saveError: string
  /** The server says the login has ended */
  loggedOut: boolean
}
export const POLL_MS = 4000
export const POLL_MAX_MS = 60_000

const statusOf = (e: unknown) => (e as { status?: number } | null)?.status ?? 0

export function createTripSync(tripId: string, api: SyncApi, errorText: (e: unknown) => string) {
  let state: SyncState = { server: null, queue: [], loadError: null, saveError: '', loggedOut: false }
  const listeners = new Set<() => void>()
  /** Answers older than this are from before one of our own confirmed changes */
  let minRev = 0
  let failures = 0
  let polling: Promise<void> | null = null
  let sending = false

  function set(change: Partial<SyncState>) {
    state = { ...state, ...change }
    for (const l of listeners) l()
  }

  async function ask() {
    try {
      // Again when the answer was overtaken by our own change. Twice is enough; the next round takes the rest
      for (let n = 0; n < 2; n++) {
        const r = await api.trip(tripId, state.server?.rev)
        if (!('items' in r) || r.rev >= minRev) {
          if ('items' in r) set({ server: r })
          break
        }
      }
      failures = 0
      if (state.loadError || state.loggedOut) set({ loadError: null, loggedOut: false })
    } catch (e) {
      failures++
      const status = statusOf(e)
      if (status === 404) set({ server: null, loadError: 'gone' })
      else set({ loadError: 'offline', loggedOut: status === 401 })
    }
  }
  /** One question at a time; asking while one is under way gives that one's answer */
  function poll(): Promise<void> {
    polling ??= ask().finally(() => { polling = null })
    return polling
  }

  async function flush() {
    if (sending) return
    sending = true
    while (state.queue.length) {
      const batch = state.queue.slice(0, 50)
      const change: Partial<SyncState> = {}
      try {
        const r = await api.ops(tripId, batch)
        minRev = Math.max(minRev, r.rev)
        const s = state.server
        // Our number moves on only when nobody else's change lies in between. Otherwise it stays, so the
        // next question brings that change too
        if (s && r.rev > s.rev) change.server = { ...s, rev: r.rev === s.rev + 1 ? r.rev : s.rev, items: mergeRows(s.items, r.items) }
        if (r.rejected.length + r.missing.length) change.saveError = 'A change could not be saved'
      } catch (e) {
        change.saveError = statusOf(e) === 0 ? 'Not saved. Check the internet and try again' : errorText(e)
      }
      // In one step with the server copy, so a tick never blinks
      set({ ...change, queue: state.queue.slice(batch.length) })
    }
    sending = false
  }

  return {
    get: () => state,
    subscribe(l: () => void) {
      listeners.add(l)
      return () => { listeners.delete(l) }
    },
    push(ops: Op[]) {
      set({ saveError: '', queue: [...state.queue, ...ops] })
      void flush()
    },
    poll,
    /** How long to wait before the next question. null = stop: the trip is gone, or nobody is logged in */
    wait: (): number | null =>
      state.loadError === 'gone' || state.loggedOut ? null : Math.min(POLL_MS * 2 ** failures, POLL_MAX_MS),
  }
}
