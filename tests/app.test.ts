import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { codeHash, mayStartFamily, networkOf, newCode, newToken, sameHash } from '../functions/_lib/auth.ts'
import type { Env } from '../functions/_lib/http.ts'
import { addDays, dateRange, nightsBetween } from '../src/lib/format.ts'
import { fromTyped } from '../src/lib/makeItems.ts'
import type { Op } from '../src/lib/types.ts'
import { autoClimate, forecastDates, forecastText, summarise } from '../src/lib/weather.ts'
import { applyOps, mergeRows } from '../src/sync/ops.ts'

test('login codes are 6 digits, tokens are long, hashes depend on the address', async () => {
  for (let i = 0; i < 500; i++) assert.match(newCode(), /^\d{6}$/)
  assert.ok(newToken().length >= 43 && newToken() !== newToken())
  const s = 's'.repeat(32)
  const a = await codeHash(s, 'a@example.com', '123456')
  assert.ok(!sameHash(a, await codeHash(s, 'b@example.com', '123456')))
  assert.ok(sameHash(a, await codeHash(s, 'a@example.com', '123456')))
  await assert.rejects(codeHash('', 'a@example.com', '123456'))
})
test('who may start a family: closed unless it is opened on purpose', () => {
  const may = (env: object, email = 'a@example.com') => mayStartFamily(env as Env, email)
  assert.equal(may({}), false)
  assert.equal(may({ ALLOWED_EMAILS: '' }), false)
  assert.equal(may({ ALLOWED_EMAILS: 'b@example.com, A@example.com' }), true)
  assert.equal(may({ ALLOWED_EMAILS: 'aa@example.com,a@example.com.no' }), false)
  assert.equal(may({ SIGNUP: 'open' }), true)
  assert.equal(may({ DEV: '1' }), true)
  assert.equal(may({ DEV: '1', RESEND_API_KEY: 'x' }), false)
  assert.equal(may({ DEV: '1', SIGNUP: 'invited' }), false)
})
test('the network of an address', () => {
  assert.equal(networkOf('203.0.113.7'), '203.0.113.7')
  assert.equal(networkOf('2001:db8:1:2:3:4:5:6'), '2001:db8:1:2::/64')
  assert.equal(networkOf('2001:0DB8:0001:2::9'), '2001:db8:1:2::/64')
  assert.equal(networkOf('2001:db8::1'), '2001:db8:0:0::/64')
  assert.equal(networkOf('::1'), '0:0:0:0::/64')
})
test('dates', () => {
  assert.equal(nightsBetween('2027-03-26', '2027-03-29'), 3) // over the clock change
  assert.equal(addDays('2027-12-31', 1), '2028-01-01')
  assert.equal(dateRange('2027-02-12', '2027-02-14'), '12–14 Feb 2027')
  assert.equal(dateRange('2027-01-30', '2027-02-02'), '30 Jan – 2 Feb 2027')
  assert.equal(dateRange('2027-12-30', '2028-01-02'), '30 Dec 2027 – 2 Jan 2028')
})
test('typed items: number, known name, own name', () => {
  const pick = (t: string) => { const r = fromTyped(t, null); return [r.name, r.qty, r.item_key, r.category] }
  assert.deepEqual(pick('3 x socks'), ['Socks', 3, 'socks', 'clothes'])
  assert.deepEqual(pick('ukulele'), ['Ukulele', 1, 'c:ukulele', 'other'])
  assert.deepEqual(pick('0 x rope'), ['Rope', 1, 'c:rope', 'other'])
})
test('applyOps: insert, patch, unknown id, order; the server copy is never changed', () => {
  const row = fromTyped('ukulele', null)
  const server = [fromTyped('rope', null)]
  const was = structuredClone(server)
  const op = (o: object) => ({ opId: 'x', tripId: 't', ...o }) as Op
  const out = applyOps(server, [
    op({ kind: 'insert', row }), op({ kind: 'insert', row }), op({ kind: 'patch', id: row.id, set: { qty: 2 } }),
    op({ kind: 'patch', id: row.id, set: { qty: 3 } }), op({ kind: 'patch', id: 'nobody', set: { qty: 9 } }),
  ])
  assert.deepEqual(out, [server[0], { ...row, qty: 3 }])
  assert.deepEqual(server, was)
  assert.deepEqual(mergeRows(server, [{ ...row }, { ...server[0], packed: 1 }]), [{ ...server[0], packed: 1 }, row])
})

test('forecast: only the days it can cover', () => {
  const now = '2027-01-01'
  assert.deepEqual(forecastDates('2027-01-08', '2027-01-10', now), { from: '2027-01-08', to: '2027-01-10' })
  assert.deepEqual(forecastDates('2026-12-30', '2027-01-02', now), { from: now, to: '2027-01-02' }) // under way
  assert.deepEqual(forecastDates('2027-01-12', '2027-01-30', now), { from: '2027-01-12', to: '2027-01-15' })
  assert.equal(forecastDates('2027-01-16', '2027-01-20', now), null)
  assert.equal(forecastDates('2026-12-20', '2026-12-31', now), null)
  assert.equal(forecastDates('', '', now), null)
})
test('forecast: summary, words and warm/mild/cold', () => {
  const day = (max: (number | null)[], rain = 0, snow = 0) => ({
    temperature_2m_max: max, temperature_2m_min: max.map((x) => x === null ? null : x - 5), rain_sum: max.map(() => rain / 2), showers_sum: max.map(() => rain / 2), snowfall_sum: max.map(() => snow),
  })
  const cold = summarise(day([-4.2, 4.9, null], 0, 2), 3)!
  assert.equal(forecastText(cold), '−9 to 5 °C, snow on 2 days (first 2 days)')
  assert.equal(cold.climate, 'cold')
  assert.equal(forecastText(summarise(day([15], 1), 1)!), '10 to 15 °C, rain on 1 day')
  assert.equal(forecastText(summarise(day([4.8], 0.9), 1)!), '0 to 5 °C, dry')
  assert.equal(summarise(day([null]), 1), null)
  const warm = summarise(day([22]), 1)
  assert.deepEqual([autoClimate('beach', null), autoClimate('city', null), autoClimate('city', warm), autoClimate('beach', cold), autoClimate('ski', warm)], ['warm', 'mild', 'warm', 'cold', 'cold'])
})

test('the light and dark manifests differ only in colour, so they are the same app', () => {
  const read = (f: string) => JSON.parse(readFileSync(`public/${f}`, 'utf8'))
  const light = read('manifest.webmanifest')
  const dark = read('manifest-dark.webmanifest')
  assert.notEqual(light.theme_color, dark.theme_color)
  assert.deepEqual({ ...dark, theme_color: 0, background_color: 0 }, { ...light, theme_color: 0, background_color: 0 })
})
