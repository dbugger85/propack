// Two phones: the partner joins with the family link, and the items are shared out
import assert from 'node:assert/strict'
import { BASE, run } from './browser.mjs'
import { address, makeFamily } from './helpers.mjs'

await run('partner', async ({ page, context, shot, btn, radio, saved, newPhone }) => {
  const fam = await makeFamily('owner')
  const [name, value] = fam.cookie.split('=')
  await context.addCookies([{ name, value, url: BASE }])
  await page.goto(`${BASE}/new`)
  await radio('Ski').click()
  await btn('Make the list').click()
  await page.getByText(/^0 of \d+ packed$/).waitFor()
  const trip = page.url()

  // The link
  await page.goto(`${BASE}/family`)
  await btn('Make a family link').click()
  const link = await page.getByText(`${BASE}/join/`).innerText()
  await shot('30-family-link', true)

  // The partner's phone
  const two = await newPhone()
  await two.page.goto(link)
  await two.page.getByText('You are invited').waitFor()
  await two.shot('31-invited')
  await two.page.getByLabel('Email').fill(address('partner'))
  await two.btn('Send me a login code').click()
  await two.btn('Log in').click()
  await two.page.getByText('Adult A invites you to pack together').waitFor()
  assert.equal(await two.btn('Join').isDisabled(), true)
  await two.radio('Adult B').click()
  await two.shot('32-join')
  await two.btn('Join').click()
  await two.page.getByText('Coming up').waitFor()
  await two.page.getByText('Ski trip').click()
  await two.radio('Mine').click()
  await two.page.getByRole('heading', { name: 'Adult B' }).waitFor()
  assert.equal(await two.page.getByRole('heading', { name: 'Child C' }).count(), 0)

  // Child C's things to the partner, the tickets for one shared thing to Child D
  await page.goto(trip)
  await btn('Who packs for Child C?').click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('radio', { name: 'Adult B' }).waitFor()
  await shot('33-who-packs')
  await sheet.getByRole('radio', { name: 'Adult B' }).click()
  await btn('Change Toothpaste').click()
  await page.getByRole('dialog').getByRole('radiogroup', { name: 'Who packs it' }).getByRole('radio', { name: 'Adult B' }).click()
  await shot('34-item-packer')
  await btn('Done').click()
  await saved()
  await shot('35-given-away')

  // Live, with no reloading: the partner sees them under «Mine» and ticks one; the owner sees the tick
  await two.page.getByRole('heading', { name: 'Child C' }).waitFor()
  await two.page.getByRole('checkbox', { name: /^Toothpaste/ }).click()
  await two.page.getByText(/^1 of \d+ packed$/).waitFor()
  await two.shot('36-mine', true)
  await page.locator('[role=checkbox][aria-checked=true]', { hasText: 'Toothpaste' }).waitFor()
  await radio('Mine').click()
  await page.getByRole('heading', { name: 'Adult A' }).waitFor()
  assert.equal(await page.getByRole('heading', { name: 'Child C' }).count(), 0)
  await radio('Everyone').click()

  // Both at once: each adds something, and both end up with both
  await two.radio('Everyone').click()
  const add = async (p, what) => { const f = p.page.getByLabel('Add item for Shared'); await f.fill(what); await f.press('Enter') }
  await Promise.all([add({ page }, 'Waffle iron'), add(two, 'Chess set')])
  for (const p of [page, two.page]) for (const what of ['Waffle iron', 'Chess set']) await p.getByRole('checkbox', { name: what }).waitFor()

  // The partner renames what the owner has open: the owner sees it, and closing does not put the old name back
  await btn('Change Waffle iron').click()
  await two.btn('Change Waffle iron').click()
  await two.page.getByLabel('Name', { exact: true }).fill('Big waffle iron')
  await two.btn('Done').click()
  await page.getByRole('dialog').getByRole('heading', { name: 'Big waffle iron' }).waitFor()
  await btn('Done').click()
  await saved()
  await two.page.waitForTimeout(4500)
  assert.equal(await two.page.getByRole('checkbox', { name: 'Big waffle iron' }).count(), 1)

  // Someone new in the family shows up with their name
  await page.goto(`${BASE}/family`)
  await btn('Add a person').click()
  await page.getByLabel('Name', { exact: true }).fill('Granny')
  await page.getByRole('dialog').getByRole('button', { name: /^(Save|Add)/ }).click()
  await page.getByRole('button', { name: /^Granny/ }).waitFor()
  await page.goto(`${trip}/edit`)
  await btn('Granny').click()
  await btn('Save').click()
  await two.page.getByRole('heading', { name: 'Granny' }).waitFor()

  // A new link kills the old one; removing the login puts the partner out
  await page.goto(`${BASE}/family`)
  await btn('Make a new link').click()
  await btn('New link').click()
  await page.getByText(link).waitFor({ state: 'detached' })
  const three = await newPhone()
  await three.page.goto(link)
  await three.page.getByLabel('Email').fill(address('late'))
  await three.btn('Send me a login code').click()
  await three.btn('Log in').click()
  await three.page.getByText('This link does not work').waitFor()
  await page.getByRole('button', { name: /^Adult B/ }).click()
  await shot('37-remove-login')
  await btn('Remove login').click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click()
  await page.getByText('Can log in').nth(1).waitFor({ state: 'detached' })
  await two.page.waitForURL('**/login**') // by itself, within seconds

  // A deleted trip disappears from a phone that has it open
  const four = await newPhone()
  await four.context.addCookies([{ name, value, url: BASE }])
  await four.page.goto(trip)
  await four.page.getByText(/^1 of \d+ packed$/).waitFor()
  await page.goto(trip)
  await btn('More').click()
  await btn('Delete trip').click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
  await four.page.getByText('This trip is no longer available').waitFor()
})
