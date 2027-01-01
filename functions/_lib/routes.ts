// Every route of the server part. tests/api.test.mjs imports ROUTES and fails when a route has no
// «another family tries it» case, so a new route cannot be forgotten
import type { InvitePreview, Me } from '../../src/lib/types.ts'
import { clearCookie, endSession, mayStartFamily, newInviteCode, sessionCookie, startLogin, tokenHash, verifyLogin } from './auth.ts'
import * as db from './db.ts'
import { ApiError, bad, json, notFound, type Env } from './http.ts'
import * as v from './validate.ts'

export interface Ctx {
  env: Env
  request: Request
  url: URL
  /** From the address, e.g. :id */
  params: Record<string, string>
  body: unknown
  now: number
  email: string
  personId: string
  householdId: string
}
type Handler = (c: Ctx) => Promise<Response>
interface Route {
  method: string
  path: string
  /** open = no login needed. noFamily = logged in, family not needed. family = the default */
  access: 'open' | 'noFamily' | 'family'
  run: Handler
}

const iso = (ms: number) => new Date(ms).toISOString()
const ok = () => json({ ok: true })
const INVITE_DAYS = 7
const MAX_TRIPS = 300
const MAX_FRIEND_LINKS = 20

const isCode = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 60

/** A code is sent only to people in a family, those who may start one, and those holding a working
 *  family link or friend link */
async function mayLogIn(env: Env, email: string, invite: unknown, now: number): Promise<boolean> {
  if (mayStartFamily(env, email) || (await db.isMember(env.DB, email))) return true
  if (!isCode(invite)) return false
  if (await db.friendInviteWorks(env.DB, await tokenHash(invite), iso(now))) return true
  return db.householdByInvite(env.DB, invite, iso(now)).then(() => true, (e) => { if (e instanceof ApiError) return false; throw e })
}

async function meBody(env: Env, email: string): Promise<Me> {
  const p = await env.DB.prepare('select id, household_id from people where email = ?')
    .bind(email)
    .first<{ id: string; household_id: string }>()
  if (!p) return { email, household: null }
  return { email, me: p.id, mayInviteFriends: mayStartFamily(env, email), ...(await db.household(env.DB, p.household_id)) }
}

export const ROUTES: Route[] = [
  {
    method: 'POST', path: '/login/start', access: 'open',
    run: async ({ env, request, body, now }) => {
      const o = v.obj(body)
      const email = v.email(o.email)
      const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown'
      const { request: id, code } = await startLogin(env, email, ip, await mayLogIn(env, email, o.invite, now), now)
      return json({ request: id, ...(code ? { devCode: code } : {}) })
    },
  },
  {
    method: 'POST', path: '/login/verify', access: 'open',
    run: async ({ env, body, now }) => {
      const o = v.obj(body)
      const email = v.email(o.email)
      if (typeof o.code !== 'string' || !/^\d{6}$/.test(o.code) || typeof o.request !== 'string' || o.request.length > 100) throw bad('WRONG_CODE')
      const token = await verifyLogin(env, email, o.request, o.code, now)
      return json(await meBody(env, email), 200, { 'Set-Cookie': sessionCookie(env, token) })
    },
  },
  {
    method: 'POST', path: '/logout', access: 'noFamily',
    run: async ({ env, request }) => {
      await endSession(env, request)
      return json({ ok: true }, 200, { 'Set-Cookie': clearCookie(env) })
    },
  },
  { method: 'GET', path: '/me', access: 'noFamily', run: async ({ env, email }) => json(await meBody(env, email)) },

  {
    method: 'POST', path: '/household', access: 'noFamily',
    run: async ({ env, body, email, now }) => {
      const o = v.obj(body)
      const free = mayStartFamily(env, email)
      if (!free && !isCode(o.invite)) throw new ApiError(403, 'NOT_INVITED')
      const made = await db.createHousehold(
        env.DB,
        crypto.randomUUID(),
        { name: v.tripName(o.name), personId: v.id(o.personId), myName: v.personName(o.myName), email },
        iso(now),
        isCode(o.invite) ? await tokenHash(o.invite) : null,
        free,
      )
      if (made === 'no-invite') throw new ApiError(403, 'NOT_INVITED')
      return json(await meBody(env, email))
    },
  },
  {
    method: 'PATCH', path: '/household', access: 'family',
    run: async ({ env, body, householdId }) => {
      await db.renameHousehold(env.DB, householdId, v.tripName(v.obj(body).name))
      return ok()
    },
  },
  {
    method: 'DELETE', path: '/household', access: 'family',
    run: async ({ env, householdId }) => {
      await db.deleteHousehold(env.DB, householdId)
      return json({ ok: true }, 200, { 'Set-Cookie': clearCookie(env) })
    },
  },

  {
    method: 'POST', path: '/people', access: 'family',
    run: async ({ env, body, householdId, now }) => {
      const o = v.obj(body)
      const p = { id: v.id(o.id), name: v.personName(o.name), age_group: v.ageGroup(o.age_group) }
      await db.addPerson(env.DB, householdId, p, iso(now))
      if (!(await db.peopleIds(env.DB, householdId)).has(p.id)) throw bad()
      return ok()
    },
  },
  {
    method: 'PATCH', path: '/people/:id', access: 'family',
    run: async ({ env, body, params, householdId }) => {
      const o = v.obj(body)
      const set: Parameters<typeof db.updatePerson>[3] = {}
      if ('name' in o) set.name = v.personName(o.name)
      if ('age_group' in o) set.age_group = v.ageGroup(o.age_group)
      if ('sort' in o) set.sort = v.sort(o.sort)
      if (!Object.keys(set).length) throw bad()
      if (!(await db.updatePerson(env.DB, householdId, params.id, set))) throw notFound()
      return ok()
    },
  },
  {
    method: 'DELETE', path: '/people/:id', access: 'family',
    run: async ({ env, params, householdId }) => {
      const r = await db.deletePerson(env.DB, householdId, params.id)
      if (r === 'missing') throw notFound()
      if (r === 'login') throw new ApiError(409, 'HAS_LOGIN')
      return ok()
    },
  },

  {
    method: 'DELETE', path: '/members/:id', access: 'family',
    run: async ({ env, params, householdId, personId }) => {
      const r = await db.removeMember(env.DB, householdId, params.id)
      if (r === 'missing') throw notFound()
      if (r === 'last') throw new ApiError(409, 'LAST_MEMBER')
      return json({ ok: true }, 200, params.id === personId ? { 'Set-Cookie': clearCookie(env) } : {})
    },
  },

  {
    method: 'POST', path: '/invite', access: 'family',
    run: async ({ env, householdId, now }) => {
      await db.setInvite(env.DB, householdId, { code: newInviteCode(), expiresAt: iso(now + INVITE_DAYS * 86_400_000) })
      return ok()
    },
  },
  {
    method: 'DELETE', path: '/invite', access: 'family',
    run: async ({ env, householdId }) => {
      await db.setInvite(env.DB, householdId, null)
      return ok()
    },
  },
  {
    method: 'GET', path: '/invite/:code', access: 'noFamily',
    run: async ({ env, params, now, householdId }) => {
      const id = await db.householdByInvite(env.DB, params.code, iso(now))
      const { people } = await db.household(env.DB, id)
      const preview: InvitePreview = {
        invitedBy: people.filter((p) => p.email).map((p) => p.name),
        candidates: people.filter((p) => !p.email && p.age_group !== 'baby').map((p) => ({ id: p.id, name: p.name })),
        member: id === householdId,
      }
      return json(preview)
    },
  },
  {
    method: 'POST', path: '/invite/:code/join', access: 'noFamily',
    run: async ({ env, params, body, now, email, householdId }) => {
      const o = v.obj(body)
      const who = 'personId' in o ? { personId: v.id(o.personId) } : { name: v.personName(o.name) }
      const id = await db.householdByInvite(env.DB, params.code, iso(now))
      // Already in it (tapped twice): fine
      if (id !== householdId)
        await db.joinHousehold(env.DB, id, { email, ownHouseholdId: householdId || null, newId: crypto.randomUUID(), ...who }, iso(now))
      return json(await meBody(env, email))
    },
  },

  {
    method: 'POST', path: '/kinds', access: 'family',
    run: async ({ env, body, householdId }) => {
      const k = v.kind(body, await db.peopleIds(env.DB, householdId))
      if (!(await db.setKind(env.DB, householdId, k.id, k.set, k.whole))) throw new ApiError(409, 'KIND_NOT_SAVED')
      return ok()
    },
  },
  {
    method: 'GET', path: '/friend-invites', access: 'family',
    run: async ({ env, householdId, now }) => json({ unused: await db.friendInvites(env.DB, householdId, iso(now)) }),
  },
  {
    method: 'POST', path: '/friend-invites', access: 'family',
    run: async ({ env, householdId, email, now }) => {
      if (!mayStartFamily(env, email)) throw new ApiError(403, 'MAY_NOT_INVITE')
      const code = newInviteCode()
      const expiresAt = iso(now + INVITE_DAYS * 86_400_000)
      if (!(await db.addFriendInvite(env.DB, householdId, await tokenHash(code), iso(now), expiresAt, MAX_FRIEND_LINKS)))
        throw new ApiError(409, 'TOO_MANY_LINKS')
      return json({ code, expiresAt })
    },
  },
  {
    method: 'DELETE', path: '/friend-invites', access: 'family',
    run: async ({ env, householdId }) => {
      await db.stopFriendInvites(env.DB, householdId)
      return ok()
    },
  },
  {
    // Open, so a used link says so before anyone waits for an email. Tells nothing about who made it
    method: 'GET', path: '/friend/:code', access: 'open',
    run: async ({ env, params, now }) => {
      if (!isCode(params.code) || !(await db.friendInviteWorks(env.DB, await tokenHash(params.code), iso(now)))) throw new ApiError(404, 'FRIEND_LINK_GONE')
      return ok()
    },
  },

  {
    method: 'POST', path: '/prefs', access: 'family',
    run: async ({ env, body, householdId }) => {
      const p = v.pref(body, await db.peopleIds(env.DB, householdId))
      if (!(await db.setPref(env.DB, householdId, p.key, p.value))) throw bad()
      return ok()
    },
  },
  {
    method: 'GET', path: '/history', access: 'family',
    // One day extra, because the phone may be ahead of the server's clock. The app checks the date itself
    run: async ({ env, householdId, now }) =>
      json({ trips: await db.history(env.DB, householdId, iso(now + 86_400_000).slice(0, 10)) }),
  },

  {
    method: 'GET', path: '/trips', access: 'family',
    run: async ({ env, householdId }) => json({ trips: await db.trips(env.DB, householdId) }),
  },
  {
    method: 'POST', path: '/trips', access: 'family',
    run: async ({ env, body, householdId, now }) => {
      const o = v.obj(body)
      const family = await db.peopleIds(env.DB, householdId)
      const trip = v.trip(o.trip, family)
      const items = v.itemRows(o.items, family)
      // Sent twice (bad connection)? It is already there
      if ((await db.tripRev(env.DB, householdId, trip.id)) === null) {
        if ((await db.counts(env.DB, householdId, trip.id)).trips >= MAX_TRIPS) throw new ApiError(409, 'TOO_MANY_TRIPS')
        await db.createTrip(env.DB, householdId, trip, items, iso(now))
      }
      return json({ id: trip.id })
    },
  },
  {
    method: 'GET', path: '/trips/:id', access: 'family',
    run: async ({ env, url, params, householdId }) => {
      const known = url.searchParams.get('rev')
      if (known !== null) {
        const rev = await db.tripRev(env.DB, householdId, params.id)
        if (rev === null) throw notFound()
        if (String(rev) === known) return json({ rev })
      }
      const data = await db.tripWithItems(env.DB, householdId, params.id)
      if (!data) throw notFound()
      return json(data)
    },
  },
  {
    method: 'PATCH', path: '/trips/:id', access: 'family',
    run: async ({ env, body, params, householdId, now }) => {
      const o = v.obj(body)
      const current = await db.tripWithItems(env.DB, householdId, params.id)
      if (!current) throw notFound()
      const set: Parameters<typeof db.updateTrip>[3] = {}
      if ('name' in o) set.name = v.tripName(o.name)
      if ('start_date' in o) set.start_date = v.date(o.start_date)
      if ('end_date' in o) set.end_date = v.date(o.end_date)
      v.dates(set.start_date ?? current.trip.start_date, set.end_date ?? current.trip.end_date)
      if ('settings' in o) set.settings = v.settings(o.settings)
      if ('people' in o) set.people = v.travellers(o.people, await db.peopleIds(env.DB, householdId))
      if (o.reviewed === true) set.reviewed_at = iso(now)
      if (!Object.keys(set).length) throw bad()
      await db.updateTrip(env.DB, householdId, params.id, set)
      return ok()
    },
  },
  {
    method: 'DELETE', path: '/trips/:id', access: 'family',
    run: async ({ env, params, householdId }) => {
      if (!(await db.deleteTrip(env.DB, householdId, params.id))) throw notFound()
      return ok()
    },
  },
  {
    method: 'POST', path: '/trips/:id/ops', access: 'family',
    run: async ({ env, body, params, householdId, now }) => {
      const ops = v.obj(body).ops
      if (!Array.isArray(ops) || ops.length < 1 || ops.length > 50) throw bad()
      if ((await db.tripRev(env.DB, householdId, params.id)) === null) throw notFound()
      const family = await db.peopleIds(env.DB, householdId)
      let room = v.MAX_ITEMS - (await db.counts(env.DB, householdId, params.id)).items
      const good: db.CheckedOp[] = []
      const rejected: string[] = []
      for (const raw of ops) {
        const o = v.obj(raw)
        const opId = v.id(o.opId)
        try {
          if (o.kind === 'insert') {
            const row = v.itemRow(o.row, family)
            if (room-- <= 0) throw bad()
            good.push({ opId, kind: 'insert', row })
          } else if (o.kind === 'patch') good.push({ opId, kind: 'patch', id: v.id(o.id), set: v.itemPatch(o.set, family) })
          else throw bad()
        } catch (e) {
          if (!(e instanceof ApiError)) throw e
          rejected.push(opId)
        }
      }
      return json({ ...(await db.applyOps(env.DB, householdId, params.id, good, iso(now))), rejected })
    },
  },
]

export function findRoute(method: string, path: string): { route: Route; params: Record<string, string> } | null {
  const parts = path.split('/')
  for (const route of ROUTES) {
    if (route.method !== method) continue
    const want = route.path.split('/')
    if (want.length !== parts.length) continue
    const params: Record<string, string> = {}
    if (want.every((w, i) => (w.startsWith(':') ? ((params[w.slice(1)] = parts[i]), parts[i] !== '') : w === parts[i])))
      return { route, params }
  }
  return null
}
