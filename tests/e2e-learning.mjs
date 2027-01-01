// Learning, through the screens: two past ski trips and a pasted list change the next lists
import assert from 'node:assert/strict'
import { addDays, today } from '../src/lib/format.ts'
import { BASE, run } from './browser.mjs'
import { makeFamily } from './helpers.mjs'

await run('learning', async ({ page, context, shot, btn, radio, saved }) => {
  const fam = await makeFamily('learn')
  const [name, value] = fam.cookie.split('=')
  await context.addCookies([{ name, value, url: BASE }])
  const box = (n) => page.getByRole('checkbox', { name: n, exact: true })
  const newTrip = async (type, start) => {
    await page.goto(`${BASE}/new`)
    await radio(type).click()
    if (start) await page.getByLabel('From').fill(start)
    await btn('Make the list').click()
    await page.getByText(/^0 of \d+ packed$/).waitFor()
  }
  const add = async (who, what) => {
    await page.getByLabel(`Add item for ${who}`).fill(what)
    await page.getByLabel(`Add item for ${who}`).press('Enter')
    await box(what).waitFor()
  }
  const removeFirst = async (what) => { await btn(`Change ${what}`).first().click(); await btn('Remove').click(); await page.getByText(`${what} removed`).waitFor() }

  // First ski trip, over: ukulele added, goggles removed for Adult A, reviewed
  await newTrip('Ski', addDays(today(), -30))
  await add('Adult A', 'Ukulele')
  await removeFirst('Ski goggles')
  await box('Ukulele').click()
  await saved()
  await page.goto(BASE)
  await page.getByText('How did it go?').click()
  await page.getByText('Tap what you did not use').waitFor()
  await btn('Spare mittens').first().click()
  await page.getByLabel('Add something you missed').fill('Hot chocolate')
  await page.getByLabel('Add something you missed').press('Enter')
  await btn('Take back Hot chocolate').waitFor()
  await saved()
  await shot('20-review', true)
  await btn('Done').click()
  await page.getByText('Earlier').waitFor()
  assert.equal(await page.getByText('How did it go?').count(), 0)

  // Second: the ukulele is offered, the missed thing is on the list, the goggles are under «Maybe» for Adult A only
  await newTrip('Ski', addDays(today(), -10))
  assert.equal(await box('Hot chocolate').count(), 1)
  assert.equal(await box('Ukulele').count(), 0)
  assert.equal(await box('Ski goggles').count(), 3)
  await page.getByText('You brought this on an earlier ski trip').waitFor()
  await page.getByText(/^You brought this before \(/).scrollIntoViewIfNeeded()
  await shot('21-before')
  await btn('Add Ukulele').click()
  await box('Ukulele').click()
  await removeFirst('Ski goggles')
  await saved()

  // Third: ukulele on the list with its reason, goggles under «Maybe» for both who removed them
  await newTrip('Ski')
  assert.equal(await box('Ukulele').count(), 1)
  assert.equal(await box('Ski goggles').count(), 2)
  await btn('Change Ukulele').click()
  await page.getByText('You brought this on your last 2 ski trips').waitFor()
  await btn('Always bring').click()
  await page.locator('button[aria-pressed=true]', { hasText: 'Always bring' }).waitFor()
  await shot('22-reason')
  await btn('Done').click()
  await btn('Change Ski helmet').first().click()
  await btn('Never suggest').click()
  await page.locator('button[aria-pressed=true]', { hasText: 'Never suggest' }).waitFor()
  await btn('Done').click()

  // Always reaches every kind of trip; never is left out; ski habits stay on ski trips
  await newTrip('City')
  assert.equal(await box('Ukulele').count(), 1)
  assert.equal(await box('Hot chocolate').count(), 0)
  await newTrip('Ski')
  assert.equal(await box('Ski helmet').count(), 3)

  // A pasted old list
  await page.goto(`${BASE}/settings`)
  await page.getByText('Always and never').waitFor()
  await shot('23-settings', true)
  await btn('Paste a list').click()
  await page.getByLabel('The list, one item per line').fill('Beach:\n- Kite\n- 3 x mango\n- passport')
  await radio('Beach').click()
  await radio('Child C').click()
  await page.getByText('Found 3 items').waitFor()
  await shot('24-import', true)
  await btn('Save').click()
  await page.getByText('Lists you have pasted').waitFor()
  await newTrip('Beach')
  await btn('Add Kite').waitFor()
  await page.getByText('Mango × 3').waitFor()
  await page.goto(BASE)
  await page.getByText('Coming up').waitFor()
  assert.equal(await page.getByText('Beach: Child C').count(), 0)

  // Taking a choice back
  await page.goto(`${BASE}/settings`)
  await btn('Forget Ukulele').click()
  await btn('Forget Ukulele').waitFor({ state: 'detached' })
})
