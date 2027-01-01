// A real browser at phone size, shared by the browser tests. Screenshots land in tests/screenshots/
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

export const BASE = process.env.BASE
const shots = 'tests/screenshots'

export async function run(name, test) {
  mkdirSync(shots, { recursive: true })
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium' })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: 'light' })
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  const problems = []
  page.on('dialog', (d) => { problems.push(`browser dialog: ${d.message()}`); void d.dismiss() })
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`))
  page.on('console', (m) => {
    // 401: not logged in yet. 400: a wrong code typed on purpose
    if (m.type() === 'error' && !/status of 40[01]|ERR_INTERNET_DISCONNECTED/.test(m.text())) problems.push(`console: ${m.text()}`)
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
  try {
    await test({ page, context, shot, btn, radio, saved })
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
