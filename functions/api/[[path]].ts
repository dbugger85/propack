// The one way in to the server part. Every request goes through the same checks, in this order
// (docs/build.md 2.2): route, same site, login, family, then the handler
import { readSession } from '../_lib/auth.ts'
import { ApiError, bad, isDev, json, notFound, type Env } from '../_lib/http.ts'
import { findRoute } from '../_lib/routes.ts'

const MAX_BODY = 512 * 1024

export const onRequest: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const url = new URL(request.url)
    if (env.HOST && !isDev(env) && url.hostname !== env.HOST) throw notFound()
    const found = findRoute(request.method, url.pathname.replace(/^\/api/, ''))
    if (!found) throw notFound()
    const { route, params } = found

    let body: unknown
    if (request.method !== 'GET') {
      if (request.headers.get('Origin') !== url.origin) throw new ApiError(403, 'BAD_ORIGIN')
      if (!/^application\/json\b/i.test(request.headers.get('Content-Type') ?? '')) throw bad()
      const raw = await request.text()
      if (raw.length > MAX_BODY) throw bad()
      try {
        body = JSON.parse(raw)
      } catch {
        throw bad()
      }
    }

    const now = Date.now()
    const base = { env, request, url, params, body, now }
    if (route.access === 'open') return await route.run({ ...base, email: '', personId: '', householdId: '' })

    const session = await readSession(env, request, now)
    if (!session) throw new ApiError(401, 'NOT_LOGGED_IN')
    if (route.access === 'family' && !session.householdId) throw new ApiError(403, 'NO_FAMILY')
    const res = await route.run({
      ...base,
      email: session.email,
      personId: session.personId ?? '',
      householdId: session.householdId ?? '',
    })
    if (session.renewCookie && !res.headers.has('Set-Cookie')) res.headers.set('Set-Cookie', session.renewCookie)
    return res
  } catch (e) {
    if (e instanceof ApiError) return json({ error: e.code }, e.status)
    console.error(e)
    return json({ error: 'SERVER_ERROR' }, 500)
  }
}
