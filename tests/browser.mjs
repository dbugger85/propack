// A real browser at phone size, shared by the browser tests. Screenshots land in tests/screenshots/
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

export const BASE = process.env.BASE
const shots = 'tests/screenshots'

/** «Rainytown»: 10 to 15 degrees, rain the first day. Anything else is not found */
function weather(url) {
  if (url.pathname.endsWith('/search'))
    return url.searchParams.get('name') === 'Rainytown' ? { results: [{ name: 'Rainytown', admin1: 'Region', country: 'Country', latitude: 60.123, longitude: 10.456 }] } : {}
  const n = (Date.parse(url.searchParams.get('end_date')) - Date.parse(url.searchParams.get('start_date'))) / 86_400_000 + 1
  const all = (x) => Array(n).fill(x)
  return { daily: { temperature_2m_max: all(15), temperature_2m_min: all(10), rain_sum: all(0).with(0, 6), showers_sum: all(0), snowfall_sum: all(0) } }
}
export async function run(name, test) {
  mkdirSync(shots, { recursive: true })
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium' })
  const problems = []
  /** A phone of its own, with its own login */
  const newPhone = async ({ offlineCopy = false } = {}) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: 'light', serviceWorkers: offlineCopy ? 'allow' : 'block' })
    // The tests never ask the real weather service, unless told to: LIVE_WEATHER=1
    if (!process.env.LIVE_WEATHER) await context.route(/open-meteo\.com/, (r) => r.fulfill({ json: weather(new URL(r.request().url())) }))
    const page = await context.newPage()
    page.setDefaultTimeout(8000)
    page.on('dialog', (d) => { problems.push(`browser dialog: ${d.message()}`); void d.dismiss() })
    page.on('pageerror', (e) => problems.push(`page error: ${e.message}`))
    page.on('console', (m) => {
      // 401: not logged in yet. 400: a wrong code typed on purpose. 404: a family link that was replaced
      if (m.type() === 'error' && !/status of 40[014]|ERR_INTERNET_DISCONNECTED|ERR_FAILED/.test(m.text())) problems.push(`console: ${m.text()}`)
    })
    const shot = async (file, full = false) => {
      await page.waitForTimeout(250)
      await page.screenshot({ path: `${shots}/${file}.png`, fullPage: full })
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      assert.ok(wide <= 0, `${file}: the page is ${wide} px too wide`)
    }
    const btn = (n, o = {}) => page.getByRole('button', { name: n, exact: true, ...o })
    const radio = (n) => page.getByRole('radio', { name: n, exact: true })
    const saved = () => page.waitForLoadState('networkidle')
    return { page, context, shot, btn, radio, saved }
  }
  const first = await newPhone()
  const { page } = first
  try {
    await test({ ...first, newPhone })
    assert.deepEqual(problems, [])
    console.log(`✔ browser test passed: ${name}`)
  } catch (e) {
    await page.screenshot({ path: `${shots}/failed-${name}.png` })
    console.log(`✖ browser test failed: ${name}, at`, page.url(), '\n', e, '\n', problems)
    process.exitCode = 1
  } finally {
    await browser.close()
  }
}
