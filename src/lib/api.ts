// Talks to the server part (functions/). Every failure becomes an ApiError with a short code
import type { Category } from '../engine/types.ts'
import type { HistoryTrip, InvitePreview, Me, Op, OpsResult, Person, Trip, TripData, TripSummary, ItemRow } from './types.ts'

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

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      ...(method === 'GET' ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) }),
      signal: AbortSignal.timeout(15_000),
    })
  } catch {
    throw new ApiError(0, 'OFFLINE')
  }
  const data = await res.json().catch(() => null)
  if (!res.ok || data === null) throw new ApiError(res.ok ? 502 : res.status, data?.error ?? 'SERVER_ERROR')
  return data as T
}

type Saved = { ok: true }
export const api = {
  loginStart: (email: string) => call<{ ok: true; devCode?: string }>('POST', '/login/start', { email }),
  loginVerify: (email: string, code: string) => call<Me>('POST', '/login/verify', { email, code }),
  logout: () => call<Saved>('POST', '/logout'),
  me: () => call<Me>('GET', '/me'),
  createHousehold: (v: { name: string; myName: string; personId: string }) => call<Me>('POST', '/household', v),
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
  history: () => call<{ trips: HistoryTrip[] }>('GET', '/history'),
  trips: () => call<{ trips: TripSummary[] }>('GET', '/trips'),
  createTrip: (trip: Omit<Trip, 'imported' | 'reviewed_at'> & { imported?: boolean }, items: ItemRow[]) => call<{ id: string }>('POST', '/trips', { trip, items }),
  /** With the rev we have: only { rev } comes back when nothing is newer */
  trip: (id: string, rev?: number) => call<TripData | { rev: number }>('GET', `/trips/${id}${rev === undefined ? '' : `?rev=${rev}`}`),
  updateTrip: (id: string, set: Partial<Pick<Trip, 'name' | 'start_date' | 'end_date' | 'settings' | 'people'>> & { reviewed?: true }) =>
    call<Saved>('PATCH', `/trips/${id}`, set),
  deleteTrip: (id: string) => call<Saved>('DELETE', `/trips/${id}`),
  /** At most 50 at a time. Only src/sync uses this */
  ops: (tripId: string, ops: Op[]) => call<OpsResult>('POST', `/trips/${tripId}/ops`, { ops }),
}
