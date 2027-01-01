// Talks to the server part (functions/). Every failure becomes an ApiError with a short code
import type { Category, TripType } from '../engine/types.ts'
import type { HistoryTrip, InvitePreview, Me, Op, OpsResult, Person, SavedKindItem, Trip, TripData, TripSummary, ItemRow } from './types.ts'

export class ApiError extends Error {
  /** 0 = no answer (offline) */
  status: number
  code: string
  constructor(status: number, code: string) {
    super(code)
    this.status = status
    this.code = code
  }
}

async function call<T>(method: string, path: string, body?: unknown, keepalive = false): Promise<T> {
  let res: Response
  const text = JSON.stringify(body ?? {})
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      ...(method === 'GET' ? {} : { headers: { 'Content-Type': 'application/json' }, body: text }),
      // Lets a small save finish when the phone is put away. Browsers refuse it for large ones
      keepalive: keepalive && text.length < 30_000,
      signal: AbortSignal.timeout(15_000),
    })
  } catch {
    throw new ApiError(0, 'OFFLINE')
  }
  const data = await res.json().catch(() => null)
  // Not our server talking (a hotel's login page, or Cloudflare itself): never take its «404» as «deleted»
  if (res.ok ? data === null : typeof data?.error !== 'string') throw new ApiError(502, 'SERVER_ERROR')
  if (!res.ok) throw new ApiError(res.status, data.error)
  return data as T
}

type Saved = { ok: true }
/** The parts of a kind of trip to change */
export interface KindChange {
  name?: string | null
  base?: TripType
  hidden?: true | null
  removed?: true | null
  items?: Record<string, SavedKindItem | null>
}
export const api = {
  /** invite: the code of a family link, which lets a new person log in */
  loginStart: (email: string, invite?: string) => call<{ request: string; devCode?: string }>('POST', '/login/start', { email, invite }),
  loginVerify: (email: string, request: string, code: string) => call<Me>('POST', '/login/verify', { email, request, code }),
  logout: () => call<Saved>('POST', '/logout'),
  me: () => call<Me>('GET', '/me'),
  friendLinks: () => call<{ unused: number }>('GET', '/friend-invites'),
  makeFriendLink: () => call<{ code: string; expiresAt: string }>('POST', '/friend-invites'),
  stopFriendLinks: () => call<Saved>('DELETE', '/friend-invites'),
  friendLinkWorks: (code: string) => call<Saved>('GET', `/friend/${encodeURIComponent(code)}`),
  /** invite: the code of a friend link */
  createHousehold: (v: { name: string; myName: string; personId: string; invite?: string }) => call<Me>('POST', '/household', v),
  deleteHousehold: () => call<Saved>('DELETE', '/household'),
  addPerson: (p: Pick<Person, 'id' | 'name' | 'age_group'>) => call<Saved>('POST', '/people', p),
  updatePerson: (id: string, set: Partial<Pick<Person, 'name' | 'age_group' | 'sort'>>) => call<Saved>('PATCH', `/people/${id}`, set),
  deletePerson: (id: string) => call<Saved>('DELETE', `/people/${id}`),
  removeMember: (id: string) => call<Saved>('DELETE', `/members/${id}`),
  invite: () => call<Saved>('POST', '/invite'),
  stopInvite: () => call<Saved>('DELETE', '/invite'),
  invitePreview: (code: string) => call<InvitePreview>('GET', `/invite/${encodeURIComponent(code)}`),
  join: (code: string, who: { personId: string } | { name: string }) => call<Me>('POST', `/invite/${encodeURIComponent(code)}/join`, who),
  setPref: (v: { key: string; personId: string | null; pref: 'always' | 'never' | null; name: string; category: Category }) =>
    call<Saved>('POST', '/prefs', v),
  /** set: only what changes; null inside takes a change away. null = delete the kind, or all changes to a built-in one */
  setKind: (id: string, set: KindChange | null) => call<Saved>('POST', '/kinds', { id, set }),
  history: () => call<{ trips: HistoryTrip[] }>('GET', '/history'),
  trips: () => call<{ trips: TripSummary[] }>('GET', '/trips'),
  createTrip: (trip: Omit<Trip, 'imported' | 'reviewed_at'> & { imported?: boolean }, items: ItemRow[]) => call<{ id: string }>('POST', '/trips', { trip, items }),
  /** With the rev we have: only { rev } comes back when nothing is newer */
  trip: (id: string, rev?: number) => call<TripData | { rev: number }>('GET', `/trips/${id}${rev === undefined ? '' : `?rev=${rev}`}`),
  updateTrip: (id: string, set: Partial<Pick<Trip, 'name' | 'start_date' | 'end_date' | 'settings' | 'people'>> & { reviewed?: true }) =>
    call<Saved>('PATCH', `/trips/${id}`, set),
  deleteTrip: (id: string) => call<Saved>('DELETE', `/trips/${id}`),
  /** At most 50 at a time. Only src/sync uses this */
  ops: (tripId: string, ops: Op[]) => call<OpsResult>('POST', `/trips/${tripId}/ops`, { ops }, true),
}
