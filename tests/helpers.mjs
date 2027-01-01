// Made-up users talking to the local server with fetch, keeping their own cookie
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export const BASE = process.env.BASE ?? 'http://127.0.0.1:8788'
export const uid = () => randomUUID()

/** The local database file, to look inside and to make things old. Tests only */
export function openDb() {
  const files = []
  const walk = (d) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f)
      if (statSync(p).isDirectory()) walk(p)
      else if (f.endsWith('.sqlite') && p.includes('D1')) files.push(p)
    }
  }
  walk(process.env.DB_DIR ?? '.wrangler/state')
  for (const f of files) {
    const db = new DatabaseSync(f, { timeout: 5000 })
    if (db.prepare("select 1 from sqlite_master where name = 'login_codes'").get()) return db
    db.close()
  }
  throw new Error('Local database not found')
}

export async function call(user, method, path, body, { headers = {}, raw } = {}) {
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: {
      ...(method === 'GET' ? {} : { 'Content-Type': 'application/json', Origin: BASE }),
      ...(user?.cookie ? { Cookie: user.cookie } : {}),
      ...headers,
    },
    body: method === 'GET' ? undefined : (raw ?? JSON.stringify(body ?? {})),
  })
  const text = await res.text()
  return { status: res.status, body: text ? JSON.parse(text) : null, setCookie: res.headers.get('set-cookie') }
}
export async function ok(user, method, path, body) {
  const r = await call(user, method, path, body)
  assert.equal(r.status, 200, `${method} ${path} → ${r.status} ${JSON.stringify(r.body)}`)
  return r.body
}
export async function expectError(promise, status, code) {
  const r = await promise
  assert.equal(r.status, status, JSON.stringify(r.body))
  if (code) assert.equal(r.body.error, code)
  return r
}
export const address = (label) => `${label}-${uid().slice(0, 8)}@example.com`

export async function login(email, invite) {
  const { request, devCode } = await ok(null, 'POST', '/login/start', { email, invite })
  const r = await call(null, 'POST', '/login/verify', { email, request, code: devCode })
  assert.equal(r.status, 200, JSON.stringify(r.body))
  return { email, cookie: r.setCookie.split(';')[0], setCookie: r.setCookie, code: devCode, request }
}
/** A logged-in user with a family of four */
export async function makeFamily(label) {
  const user = await login(address(label))
  const me = uid()
  await ok(user, 'POST', '/household', { name: `Family ${label}`, myName: 'Adult A', personId: me })
  const people = [me]
  for (const [name, age_group] of [['Adult B', 'adult'], ['Child C', 'child'], ['Child D', 'child']]) {
    const id = uid()
    await ok(user, 'POST', '/people', { id, name, age_group })
    people.push(id)
  }
  return { ...user, me, people }
}
export const settings = {
  climate: 'cold', flying: false, driving: true, swimming: false, laundry: false, abroad: false, destination: '', place: null,
}
export const item = (over = {}) => ({
  id: uid(), person_id: null, packer_id: null, item_key: 'socks', name: 'Socks', category: 'clothes', qty: 3,
  rule_qty: 3, packed: 0, state: 'list', suggested: 'list', origin: 'rule', reason: '{"kind":"rule"}', review: null, ...over,
})
export const trip = (fam, over = {}) => ({
  id: uid(), name: 'Ski trip', trip_type: 'ski', start_date: '2027-02-12', end_date: '2027-02-14', settings,
  people: fam.people, ...over,
})
export async function makeTrip(fam, items = [item()], over = {}) {
  const t = trip(fam, over)
  await ok(fam, 'POST', '/trips', { trip: t, items })
  return { ...t, items }
}
export const patch = (id, set) => ({ opId: uid(), kind: 'patch', id, set })
export const insert = (row) => ({ opId: uid(), kind: 'insert', row })
