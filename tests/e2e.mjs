// The whole of phase 1 in a real browser at phone size. Run with npm run e2e (after npm run build).
// Screenshots land in tests/screenshots/
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE
const shots = 'tests/screenshots'
mkdirSync(shots, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium' })
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: 'light' })
const page = await context.newPage()
page.setDefaultTimeout(8000)
const problems = []
page.on('dialog', (d) => { problems.push(`browser dialog: ${d.message()}`); void d.dismiss() })
page.on('pageerror', (e) => problems.push(`page error: ${e.message}`))
page.on('console', (m) => {
  // 401: not logged in yet. 400: the wrong code typed on purpose
  if (m.type() === 'error' && !/status of 40[01]/.test(m.text())) problems.push(`console: ${m.text()}`)
})
const shot = async (name, full = false) => {
  await page.waitForTimeout(250)
  await page.screenshot({ path: `${shots}/${name}.png`, fullPage: full })
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  assert.ok(wide <= 0, `${name}: the page is ${wide} px too wide`)
}
const btn = (name, o = {}) => page.getByRole('button', { name, exact: true, ...o })
const radio = (name) => page.getByRole('radio', { name, exact: true })
const saved = () => page.waitForLoadState('networkidle')

try {
  // Log in
  await page.goto(`${BASE}/`)
  await page.waitForURL('**/login**')
  await shot('01-login')
  await page.getByLabel('Email').fill('adult.a@example.com')
  await btn('Send me a login code').click()
  const code = page.getByLabel('Code from the email')
  await code.waitFor()
  const right = await code.inputValue()
  assert.match(right, /^\d{6}$/)
  await code.fill(right === '000000' ? '111111' : '000000')
  await btn('Log in').click()
  await page.getByText('That code is not right').waitFor()
  await shot('02-wrong-code')
  await code.fill(right)
  await btn('Log in').click()

  // Family of four
  await page.waitForURL('**/welcome')
  await page.getByLabel('Your name').fill('Adult A')
  for (const [i, name] of ['Adult B', 'Child C', 'Child D'].entries()) {
    await btn('Add a person').click()
    await page.getByLabel('Name', { exact: true }).nth(i).fill(name)
  }
  await shot('03-welcome', true)
  await btn('Done').click()
  await page.getByText('No trips yet').waitFor()
  await shot('04-empty')

  // Ski weekend
  await btn('New trip').click()
  await radio('Ski').click()
  await btn('Driving').click()
  assert.equal(await radio('Cold').getAttribute('aria-checked'), 'true')
  await shot('05-new-trip', true)
  await btn('Make the list').click()
  await page.getByText(/^0 of \d+ packed$/).waitFor()
  await shot('06-trip')
  await shot('07-trip-full', true)

  // Tick, change, add, remove, undo
  const tick = page.getByRole('checkbox', { name: /^Ski helmet/ }).first()
  await tick.click()
  await page.getByText(/^1 of \d+ packed$/).waitFor()
  await btn('Change Ski goggles').first().click()
  await btn('More Ski goggles').click()
  await shot('08-item')
  await btn('Done').click()
  await page.getByLabel('Add item for Adult A').fill('ukulele')
  await page.getByLabel('Add item for Adult A').press('Enter')
  await page.getByRole('checkbox', { name: 'Ukulele' }).waitFor()
  await page.getByLabel('Add item for Child C').fill('bal')
  await btn('Ball').waitFor()
  await shot('09-typing')
  await page.getByLabel('Add item for Child C').fill('')
  await btn('Change Ski boots').first().click()
  await btn('Remove').click()
  await page.getByText('Ski boots removed').waitFor()
  assert.equal(await page.getByRole('checkbox', { name: 'Ski boots' }).count(), 3)
  await shot('10-removed')
  await btn('Undo').click()
  assert.equal(await page.getByRole('checkbox', { name: 'Ski boots' }).count(), 4)
  await radio('Child C').click()
  await page.getByText(/^Maybe \(/).click()
  await shot('11-child-maybe', true)
  await btn('Add Book').click()
  await page.getByRole('checkbox', { name: 'Book' }).waitFor()
  await saved()
  await page.reload()
  await page.getByText(/^1 of \d+ packed$/).waitFor()
  assert.equal(await page.getByRole('checkbox', { name: 'Ukulele' }).count(), 1)
  assert.equal(await page.getByRole('checkbox', { name: 'Book' }).count(), 1)
  assert.equal(await page.getByRole('checkbox', { name: 'Ski goggles × 2' }).count(), 1)
  assert.equal(await page.getByRole('checkbox', { name: 'Ski boots' }).count(), 4)

  // Take one person off, then put them back
  const edit = async () => { await btn('More').click(); await btn('Edit trip').click(); await page.getByText('Who is coming?').waitFor() }
  await edit()
  await btn('Child D').click()
  await btn('Save').click()
  await page.getByText(/Remove Child D and their \d+ items/).waitFor()
  await shot('12-confirm')
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click()
  await page.getByText(/of \d+ packed$/).first().waitFor()
  assert.equal(await page.getByRole('heading', { name: 'Child D' }).count(), 0)
  await edit()
  await btn('Child D').click()
  await btn('Save').click()
  await page.getByRole('heading', { name: 'Child D' }).waitFor()
  assert.equal(await page.getByRole('checkbox', { name: 'Ski helmet' }).count(), 4)

  // Offline: says so and does not pretend it was saved
  await context.setOffline(true)
  await page.getByRole('checkbox', { name: 'Ski helmet' }).nth(1).click()
  await page.getByText('Not saved. Check the internet').waitFor()
  await context.setOffline(false)

  // Family, settings, dark
  await page.goto(`${BASE}/family`)
  await page.getByText('Can log in').waitFor()
  await shot('13-family')
  await page.goto(`${BASE}/settings`)
  await btn('Colours: As the phone. Tap to change').click()
  await btn('Colours: Light. Tap to change').click()
  await btn('Colours: Dark. Tap to change').waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.dataset.mode), 'dark')
  await shot('14-settings-dark')
  await page.goto(`${BASE}/`)
  await page.getByText('Coming up').waitFor()
  await shot('15-home-dark')
  await page.getByText('Ski trip').first().click()
  await page.getByText(/of \d+ packed$/).first().waitFor()
  await shot('16-trip-dark')

  // Everything can be deleted
  await page.goto(`${BASE}/settings`)
  await btn('Delete everything').click()
  await page.getByLabel(/Type DELETE/).fill('delete')
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
  await page.waitForURL('**/login**')
  assert.deepEqual(problems.filter((p) => !/ERR_INTERNET_DISCONNECTED/.test(p)), [])
  console.log('✔ browser test passed')
} catch (e) {
  await page.screenshot({ path: `${shots}/failed.png` })
  console.log('✖ browser test failed at', page.url(), '\n', e, '\n', problems)
  process.exitCode = 1
} finally {
  await browser.close()
}
