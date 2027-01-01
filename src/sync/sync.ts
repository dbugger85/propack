// The user's trips on this phone: the server copies, our changes on their way, and «anything new?»
// (docs/build.md part 5). A change is stored on the phone before anything is sent, and leaves the store
// only when the server has it. No React in here, and the outside world comes in as arguments, so the
// tests can drive it with a fake server, a fake store and a fake clock
import type { Saved } from '../lib/saved.ts'
import type { ItemRow, Op, OpsResult, TripData, TripSummary } from '../lib/types.ts'
import { applyOps, mergeRows } from './ops.ts'

export interface SyncApi {
  /** Only { rev } when nothing is newer than the rev we have */
  trip: (id: string, rev?: number) => Promise<TripData | { rev: number }>
  ops: (id: string, ops: Op[]) => Promise<OpsResult>
  trips: () => Promise<{ trips: TripSummary[] }>
}
export interface TripState {
  server: TripData | null
  loadError: 'gone' | 'offline' | null
}
export interface SyncState {
  /** For all trips, not confirmed by the server yet, oldest first */
  queue: Op[]
  /** The last call got no proper answer */
  offline: boolean
  /** The server says the login has ended. The queue is kept until the same person logs in again */
  loggedOut: boolean
  /** Changes the server refused */
  lost: number
  /** This phone cannot store anything, so unsent changes live only as long as the app is open */
  notStored: boolean
}
interface Stored extends TripData {
  /** Answers older than this are from before one of our own confirmed changes */
  minRev: number
}
interface World {
  saved: Saved
  api: SyncApi
  later: (run: () => void, ms: number) => () => void
  /** Runs it unless another tab is sending right now; false = it was not run */
  alone: (run: () => Promise<void>) => Promise<boolean>
}
export const SEND_MS = 300
export const RETRY_MS = [5000, 15_000, 60_000]
export const POLL_MS = 4000
export const POLL_MAX_MS = 60_000
const QUEUE = 'queue'
const tripName = (id: string) => `trip:${id}`

const statusOf = (e: unknown) => (e as { status?: number } | null)?.status ?? 0
/** Nobody answered, or the server is in trouble or busy: the same call may work later */
const worthRetrying = (status: number) => status === 0 || status >= 500 || status === 429

export type Sync = ReturnType<typeof createSync>
export function createSync({ saved, api, later, alone }: World) {
  const readQueue = () => saved.read<Op[]>(QUEUE) ?? []
  let state: SyncState = { queue: readQueue(), offline: false, loggedOut: false, lost: 0, notStored: false }
  const trips = new Map<string, TripState>()
  const minRev = new Map<string, number>()
  const pollFailures = new Map<string, number>()
  const polling = new Map<string, Promise<void>>()
  const listeners = new Set<() => void>()
  let sendFailures = 0
  let sending = false
  let stopped = false
  let cancelSend = () => {}

  const tell = () => { for (const l of listeners) l() }
  function set(change: Partial<SyncState>) {
    if ((Object.keys(change) as (keyof SyncState)[]).every((k) => state[k] === change[k])) return
    state = { ...state, ...change }
    tell()
  }
  /** Always from what is stored, not from memory, so a second tab's changes are never overwritten */
  function changeQueue(change: (q: Op[]) => Op[], more: Partial<SyncState> = {}) {
    if (stopped) return
    const queue = change(state.notStored ? state.queue : readQueue())
    set({ ...more, queue, notStored: !saved.write(QUEUE, queue) })
  }
  /** What we know about a trip, read from the phone the first time */
  function trip(id: string): TripState {
    let t = trips.get(id)
    if (!t) {
      const s = saved.read<Stored>(tripName(id))
      if (s) minRev.set(id, s.minRev)
      t = { server: s && { rev: s.rev, trip: s.trip, items: s.items }, loadError: null }
      trips.set(id, t)
    }
    return t
  }
  function setTrip(id: string, change: Partial<TripState>) {
    if (stopped) return
    const now = { ...trip(id), ...change }
    trips.set(id, now)
    // A copy that cannot be stored only means this trip does not open offline
    if (change.server) saved.write(tripName(id), { ...change.server, minRev: minRev.get(id) ?? 0 } satisfies Stored)
    else if (change.server === null) saved.remove(tripName(id))
    tell()
  }
  function gone(id: string) {
    setTrip(id, { server: null, loadError: 'gone' })
    if (state.queue.some((o) => o.tripId === id)) changeQueue((q) => q.filter((o) => o.tripId !== id))
  }

  async function ask(id: string) {
    try {
      // Again when the answer was overtaken by our own change. Twice is enough; the next round takes the rest
      for (let n = 0; n < 2; n++) {
        const r = await api.trip(id, trip(id).server?.rev)
        if (!('items' in r) || r.rev >= (minRev.get(id) ?? 0)) {
          if ('items' in r) setTrip(id, { server: r, loadError: null })
          break
        }
      }
      pollFailures.delete(id)
      if (trip(id).loadError) setTrip(id, { loadError: null })
      set({ offline: false })
      // There is contact again, so do not wait for the retry timer
      if (state.queue.length && sendFailures) void flush()
    } catch (e) {
      const status = statusOf(e)
      if (status === 404) return gone(id)
      pollFailures.set(id, (pollFailures.get(id) ?? 0) + 1)
      setTrip(id, { loadError: 'offline' })
      if (status === 401) set({ loggedOut: true })
      else set({ offline: true })
    }
  }

  /** Sends until the queue is empty or something is in the way */
  async function drain() {
    while (!stopped) {
      const queue = state.notStored ? state.queue : readQueue()
      if (!queue.length) return set({ queue })
      const id = queue[0].tripId
      const batch = queue.filter((o) => o.tripId === id).slice(0, 50)
      const sent = new Set(batch.map((o) => o.opId))
      const without = (q: Op[]) => q.filter((o) => !sent.has(o.opId))
      try {
        const r = await api.ops(id, batch)
        minRev.set(id, Math.max(minRev.get(id) ?? 0, r.rev))
        const s = trip(id).server
        // Our number moves on only when nobody else's change lies in between. Otherwise it stays, so the
        // next question brings that change too. First the copy, then the queue: a tick never blinks, and if
        // the app is closed in between, the same changes are sent again, which is harmless
        if (s && r.rev > s.rev) setTrip(id, { server: { ...s, rev: r.rev === s.rev + 1 ? r.rev : s.rev, items: mergeRows(s.items, r.items) } })
        sendFailures = 0
        changeQueue(without, { offline: false, lost: state.lost + r.rejected.length + r.missing.length })
      } catch (e) {
        const status = statusOf(e)
        if (status === 401) return set({ loggedOut: true })
        if (worthRetrying(status)) {
          set({ offline: true })
          cancelSend()
          cancelSend = later(() => void flush(), RETRY_MS[Math.min(sendFailures++, RETRY_MS.length - 1)])
          return
        }
        if (status === 404) gone(id)
        else {
          console.error('Changes refused', status)
          changeQueue(without, { lost: state.lost + batch.length })
        }
      }
    }
  }
  async function flush() {
    if (sending || stopped || state.loggedOut || !state.queue.length) return
    cancelSend()
    sending = true
    try {
      // Another tab is at it: look again in a while, in case it is closed before it is done
      if (!(await alone(drain)) && !stopped) cancelSend = later(() => void flush(), RETRY_MS[0])
    } finally {
      sending = false
    }
  }

  return {
    get: () => state,
    trip,
    subscribe(l: () => void) {
      listeners.add(l)
      return () => { listeners.delete(l) }
    },
    push(ops: Op[]) {
      if (!ops.length) return
      changeQueue((q) => [...q, ...ops])
      // A moment's wait, so a burst of ticks goes in one call. Not when it is waiting for the internet
      if (!sendFailures) {
        cancelSend()
        cancelSend = later(() => void flush(), SEND_MS)
      }
    },
    flush,
    /** One question at a time for each trip */
    poll(id: string): Promise<void> {
      let p = polling.get(id)
      if (!p) {
        p = ask(id).finally(() => polling.delete(id))
        polling.set(id, p)
      }
      return p
    },
    /** How long to wait before the next question. null = stop: the trip is gone, or nobody is logged in */
    wait: (id: string): number | null =>
      trip(id).loadError === 'gone' || state.loggedOut ? null : Math.min(POLL_MS * 2 ** (pollFailures.get(id) ?? 0), POLL_MAX_MS),
    /** At start, and when the same person is logged in again */
    start(loggedIn: boolean) {
      stopped = false
      if (loggedIn) set({ loggedOut: false })
      void flush()
    },
    /** Logged out, or someone else: nothing more is written to the phone */
    stop() {
      stopped = true
      cancelSend()
    },
    /** Another tab wrote something */
    otherTab(key: string | null) {
      if (key === null || key === saved.key(QUEUE)) set({ queue: readQueue() })
      for (const id of trips.keys()) {
        if (key !== saved.key(tripName(id))) continue
        const s = saved.read<Stored>(tripName(id))
        const mine = trip(id).server
        if (!s || (mine && (s.rev < mine.rev || s.minRev < (minRev.get(id) ?? 0)))) continue
        minRev.set(id, s.minRev)
        trips.set(id, { server: { rev: s.rev, trip: s.trip, items: s.items }, loadError: null })
        tell()
      }
    },
    /** After changing the trip itself: an answer already on its way may be from before the change */
    async reload(id: string) {
      await polling.get(id)
      await this.poll(id)
    },
    /** A trip was made, changed or deleted: the front page must not show its old list first. The new one is
     *  fetched at once, so the front page also works if the internet goes before it is opened */
    listChanged() {
      saved.remove('trips')
      api.trips().then(({ trips }) => this.saveList(trips), () => {})
    },
    /** Not after logging out: an answer may arrive late */
    saveList(list: TripSummary[]) {
      if (!stopped) saved.write('trips', list)
    },
    forgetLost: () => set({ lost: 0 }),
    /** «3 of 40 packed» with our unsent changes counted in. old = the list is from last time, so our own copy knows better */
    counted(t: TripSummary, old = false): TripSummary {
      const ops = state.queue.filter((o) => o.tripId === t.id)
      const server = ops.length || old ? trip(t.id).server : null
      if (!server) return t
      const on = applyOps(server.items, ops).filter((i: ItemRow) => i.state === 'list' && i.origin !== 'review')
      return { ...t, total: on.length, packed: on.filter((i) => i.packed).length }
    },
    /** Takes copies of old and deleted trips off the phone, but never one with unsent changes */
    tidy(list: TripSummary[], keepFrom: string) {
      const keep = new Set([...list.filter((t) => t.end_date >= keepFrom).map((t) => t.id), ...state.queue.map((o) => o.tripId)])
      for (const name of saved.names('trip:')) if (!keep.has(name.slice(5))) saved.remove(name)
    },
  }
}
