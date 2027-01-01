// Without internet: packing, closing and opening the app, and everything arriving afterwards
import assert from 'node:assert/strict'
import { BASE, run } from './browser.mjs'
import { address, login, makeFamily } from './helpers.mjs'

await run('offline', async ({ newPhone }) => {
  const fam = await makeFamily('offline')
  const [name, value] = fam.cookie.split('=')
  const one = await newPhone({ offlineCopy: true })
  const two = await newPhone()
  for (const p of [one, two]) await p.context.addCookies([{ name, value, url: BASE }])
  const { page, context, btn, radio, shot } = one
  const box = (p, n) => p.page.getByRole('checkbox', { name: n, exact: true })
  const ticked = (p) => p.page.locator('[role=checkbox][aria-checked=true]')

  await page.goto(`${BASE}/new`)
  await radio('Ski').click()
  await btn('Make the list').click()
  await page.getByText(/^0 of \d+ packed$/).waitFor()
  const trip = page.url()
  await two.page.goto(trip)
  await two.page.getByText(/^0 of \d+ packed$/).waitFor()
  // The app's own copy is ready
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => navigator.serviceWorker.controller || new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r))))

  // Flight mode: five ticks and a new item
  await context.setOffline(true)
  for (let i = 0; i < 4; i++) await box(one, 'Ski helmet').nth(i).click()
  await box(one, 'Toothpaste').click()
  await page.getByLabel('Add item for Shared').fill('Waffle iron')
  await page.getByLabel('Add item for Shared').press('Enter')
  await page.getByText('Offline · 6 changes waiting').waitFor()
  await page.evaluate(() => scrollTo(0, 0))
  await shot('50-offline')

  // Closed and opened again, still without internet: the list, and from there the front page
  await page.reload()
  await page.getByText(/^5 of \d+ packed$/).waitFor()
  await box(one, 'Waffle iron').waitFor()
  await page.goto(`${BASE}/`)
  await page.getByText('Trips you have opened on this phone still work').waitFor()
  await page.getByText(/^5 of \d+ packed$/).waitFor()
  assert.equal(await btn('New trip needs internet').isDisabled(), true)
  await shot('51-offline-home')
  await page.goto(`${BASE}/family`)
  await page.getByText('You are offline').waitFor()
  await page.goto(`${BASE}/settings`)
  await btn('Log out').click()
  await page.getByText('6 changes are not sent yet').waitFor()
  await shot('52-offline-logout')
  await btn('Cancel').click()
  await page.goto(trip)
  assert.equal(await ticked(two).count(), 0)

  // Meanwhile the partner packs something else. Back online, both have everything, by themselves
  await box(two, 'Sunscreen').click()
  await context.setOffline(false)
  await two.page.getByText(/^6 of \d+ packed$/).waitFor()
  await box(two, 'Waffle iron').waitFor()
  await page.getByText(/^6 of \d+ packed$/).waitFor()
  await page.getByText('Offline').waitFor({ state: 'detached' })
  assert.equal(await page.evaluate(() => Object.entries(localStorage).find(([k]) => k.endsWith(':queue'))[1]), '{"v":1,"data":[]}')

  // The login ends while changes wait: log in again, and they are sent
  await context.setOffline(true)
  await box(one, 'Blister plasters').click()
  await page.getByText('Offline · 1 change waiting').waitFor()
  await context.clearCookies()
  await context.setOffline(false)
  await page.waitForURL('**/login**')
  await page.getByText('Log in again to send your change').waitFor()
  await shot('53-login-again')
  await btn('Send me a login code').click()
  await btn('Log in').click()
  await page.getByText(/^7 of \d+ packed$/).waitFor()
  await two.page.getByText(/^7 of \d+ packed$/).waitFor()

  // Logging out without internet: nothing about the family is left, and the server hears of it later
  const cookie = (await context.cookies()).find((c) => c.name === name)
  await context.setOffline(true)
  await page.goto(`${BASE}/settings`)
  await btn('Log out').click()
  await page.waitForURL('**/login**')
  const left = await page.evaluate(() => JSON.stringify(localStorage))
  assert.ok(!/@example|Child C|Waffle/.test(left), left)
  await page.reload()
  await page.getByLabel('Email').waitFor()
  await context.setOffline(false)
  // At once when the phone says it is online, else at the next try, every 20 seconds
  await page.waitForFunction(() => !localStorage.getItem('propack:logout-pending'), null, { timeout: 25_000 })
  const r = await fetch(`${BASE}/api/me`, { headers: { Cookie: `${name}=${cookie.value}` } })
  assert.equal(r.status, 401)

  // Someone else on the same phone sees nothing of the first family
  const other = await login(address('other'))
  const [n, v] = other.cookie.split('=')
  await context.addCookies([{ name: n, value: v, url: BASE }])
  await page.goto(trip)
  await page.waitForURL('**/welcome')

  // It can be installed: the browser finds nothing missing
  const cdp = await context.newCDPSession(page)
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors')
  assert.deepEqual(installabilityErrors.filter((e) => e.errorId !== 'in-incognito'), [])
  const { errors } = await cdp.send('Page.getAppManifest')
  assert.deepEqual(errors, [])
})
