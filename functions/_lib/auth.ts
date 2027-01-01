// Login with an email code, and sessions. Specified in docs/build.md 2.5.
// Never log a code, a token or a cookie (mail.ts prints the code in development only)
import { ApiError, isDev, type Env } from './http.ts'
import { sendCode } from './mail.ts'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
export const CODE_MINUTES = 10
export const MAX_TRIES = 5
export const PER_EMAIL_HOUR = 5
export const PER_EMAIL_DAY = 10
export const PER_IP_HOUR = 20
export const TOTAL_DAY = 40
export const SESSION_DAYS = 180
const RENEW_BELOW_DAYS = 150

const enc = new TextEncoder()
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
const iso = (ms: number) => new Date(ms).toISOString()

/** 6 digits, every code equally likely */
export function newCode(): string {
  const limit = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000
  for (;;) {
    const n = crypto.getRandomValues(new Uint32Array(1))[0]
    if (n < limit) return String(n % 1_000_000).padStart(6, '0')
  }
}
export function newToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...b)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}
/** 24 characters without look-alikes, for the family link (120 bits: cannot be guessed) */
export function newInviteCode(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789A'
  return [...crypto.getRandomValues(new Uint8Array(24))].map((b) => letters[b & 31]).join('')
}
export async function codeHash(secret: string, email: string, code: string): Promise<string> {
  if (!secret || secret.length < 32) throw new Error('AUTH_SECRET is missing or too short')
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(`${email}:${code}`)))
}
export async function tokenHash(token: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(token)))
}
/** Takes the same time wherever the difference is */
export function sameHash(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

// ---------- cookie

const cookieName = (env: Env) => (isDev(env) ? 'propack' : '__Host-propack')
export function sessionCookie(env: Env, token: string, maxAge = SESSION_DAYS * 86_400): string {
  return `${cookieName(env)}=${token}; Path=/; HttpOnly;${isDev(env) ? '' : ' Secure;'} SameSite=Lax; Max-Age=${maxAge}`
}
export const clearCookie = (env: Env) => sessionCookie(env, '', 0)
function readCookie(env: Env, request: Request): string | null {
  const name = cookieName(env)
  for (const part of (request.headers.get('Cookie') ?? '').split(';')) {
    const at = part.indexOf('=')
    if (part.slice(0, at).trim() === name) return part.slice(at + 1).trim() || null
  }
  return null
}

// ---------- login

/** May this address start a family? On the live site only those on the owner's list, unless it is set to open */
export function mayStartFamily(env: Env, email: string): boolean {
  if (env.SIGNUP === 'open') return true
  if (env.SIGNUP !== 'invited' && isDev(env)) return true
  return (env.ALLOWED_EMAILS ?? '').toLowerCase().split(/[\s,;]+/).includes(email)
}
/** One home has billions of IPv6 addresses, so those are counted by network (the first half) */
export function networkOf(ip: string): string {
  if (!ip.includes(':')) return ip
  const [head, tail] = ip.toLowerCase().split('::')
  const a = head ? head.split(':') : []
  const b = tail ? tail.split(':') : []
  const all = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b]
  return all.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':') + '::/64'
}

/**
 * Sends a code. Returns the id of this request, which must come back with the code, and in development
 * the code. For an address that may not use the app nothing is sent and nothing is stored, and the answer
 * looks the same
 */
export async function startLogin(env: Env, email: string, ip: string, known: boolean, now: number): Promise<{ request: string; code?: string }> {
  const request = newToken()
  if (!known) return { request }
  const db = env.DB
  const code = newCode()
  const address = await codeHash(env.AUTH_SECRET, email, 'address')
  const hash = await codeHash(env.AUTH_SECRET, email, code)
  const t = iso(now)
  const results = await db.batch([
    db.prepare('delete from login_codes where created_at < ?').bind(iso(now - DAY)),
    db.prepare('delete from sessions where expires_at <= ?').bind(t),
    // The limits and the insert are one statement, so many requests at once cannot slip past
    db
      .prepare(
        `insert into login_codes (address_hash, request_hash, code_hash, ip, created_at, expires_at)
         select ?1, ?7, ?2, ?3, ?4, ?5
         where (select count(*) from login_codes where address_hash = ?1 and created_at > ?6) < ${PER_EMAIL_HOUR}
           and (select count(*) from login_codes where address_hash = ?1) < ${PER_EMAIL_DAY}
           and (select count(*) from login_codes where ip = ?3 and created_at > ?6) < ${PER_IP_HOUR}
           and (select count(*) from login_codes) < ${TOTAL_DAY}
         returning id`,
      )
      .bind(address, hash, networkOf(ip), t, iso(now + CODE_MINUTES * MINUTE), iso(now - 60 * MINUTE), await tokenHash(request)),
  ])
  if (!results[2].results.length) throw new ApiError(429, 'TOO_MANY')
  await sendCode(env, email, code)
  return { request, code: isDev(env) ? code : undefined }
}

/** Right code for that request → a new session's token. Wrong, old, used or tried too often → the same error */
export async function verifyLogin(env: Env, email: string, request: string, code: string, now: number): Promise<string> {
  const db = env.DB
  const wrong = new ApiError(400, 'WRONG_CODE')
  // Counts the try before checking it, in one statement: parallel guesses cannot get extra tries
  const row = await db
    .prepare(
      `update login_codes set attempts = attempts + 1
       where request_hash = ?1 and expires_at > ?2 and attempts < ${MAX_TRIES}
       returning id, code_hash`,
    )
    .bind(await tokenHash(request), iso(now))
    .first<{ id: number; code_hash: string }>()
  // The hash covers the address too, so a request for one address cannot log in another
  if (!row || !sameHash(row.code_hash, await codeHash(env.AUTH_SECRET, email, code))) throw wrong
  // Use the code up. Only one of two simultaneous logins with the same code gets through
  const used = await db
    .prepare('update login_codes set expires_at = created_at where id = ? and expires_at > ?')
    .bind(row.id, iso(now))
    .run()
  if (!used.meta.changes) throw wrong
  const token = newToken()
  await db
    .prepare('insert into sessions (token_hash, email, created_at, expires_at) values (?, ?, ?, ?)')
    .bind(await tokenHash(token), email, iso(now), iso(now + SESSION_DAYS * DAY))
    .run()
  return token
}

export interface Session {
  email: string
  personId: string | null
  householdId: string | null
  /** Set when the login was just extended and the cookie must be sent again */
  renewCookie?: string
}
export async function readSession(env: Env, request: Request, now: number): Promise<Session | null> {
  const token = readCookie(env, request)
  if (!token) return null
  const hash = await tokenHash(token)
  const s = await env.DB.prepare(
    `select s.email, s.expires_at, p.id as person_id, p.household_id from sessions s
     left join people p on p.email = s.email where s.token_hash = ? and s.expires_at > ?`,
  )
    .bind(hash, iso(now))
    .first<{ email: string; expires_at: string; person_id: string | null; household_id: string | null }>()
  if (!s) return null
  const session: Session = { email: s.email, personId: s.person_id, householdId: s.household_id }
  if (Date.parse(s.expires_at) - now < RENEW_BELOW_DAYS * DAY) {
    await env.DB.prepare('update sessions set expires_at = ? where token_hash = ?').bind(iso(now + SESSION_DAYS * DAY), hash).run()
    session.renewCookie = sessionCookie(env, token)
  }
  return session
}
export async function endSession(env: Env, request: Request): Promise<void> {
  const token = readCookie(env, request)
  if (token) await env.DB.prepare('delete from sessions where token_hash = ?').bind(await tokenHash(token)).run()
}
