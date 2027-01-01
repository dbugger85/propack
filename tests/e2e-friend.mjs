// «Invite a friend»: the friend starts a family of their own, and the link works once
import assert from 'node:assert/strict'
import { BASE, run } from './browser.mjs'
import { address, login, makeFamily } from './helpers.mjs'

await run('friend', async ({ page, context, shot, btn, newPhone }) => {
  const fam = await makeFamily('owner')
  const [name, value] = fam.cookie.split('=')
  await context.addCookies([{ name, value, url: BASE }])
  await page.goto(`${BASE}/settings`)
  await btn('Make a friend link').click()
  const first = await page.getByText(`${BASE}/friend/`).innerText()
  await page.getByText('1 link not used yet').waitFor()
  await shot('50-friend-link', true)

  // The friend's phone
  const two = await newPhone()
  await two.page.goto(first)
  await two.page.getByText('You are invited').waitFor()
  await two.shot('51-friend-invited')
  await two.page.getByLabel('Email').fill(address('friend'))
  await two.btn('Send me a login code').click()
  await two.btn('Log in').click()
  await two.page.getByText('Who do you pack for?').waitFor()
  await two.page.getByLabel('Your name').fill('Friend F')
  await two.btn('Done').click()
  await two.page.getByText('No trips yet').waitFor()
  await two.page.goto(`${BASE}/family`)
  await two.page.getByText('Friend F').first().waitFor()
  assert.equal(await two.page.getByText('Adult A').count(), 0)

  // Used once: the next one to open it is told so, before any email
  const three = await newPhone()
  await three.page.goto(first)
  await three.page.getByText('This link does not work any more').waitFor()
  await three.shot('52-friend-used')

  // Someone already logged in, without a family, who opens a link goes straight to making one
  await page.reload()
  await btn('Make a friend link').click()
  const second = await page.getByText(`${BASE}/friend/`).innerText()
  assert.notEqual(second, first)
  const [n, v] = (await login(address('ready'))).cookie.split('=')
  await three.context.addCookies([{ name: n, value: v, url: BASE }])
  await three.page.goto(second)
  await three.page.getByText('Who do you pack for?').waitFor()

  // Stopping
  await btn('Stop it').click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Stop links' }).click()
  await page.getByText('not used yet').waitFor({ state: 'detached' })
  assert.equal(await page.getByText(`${BASE}/friend/`).count(), 0)
  // The owner opening a friend link just comes home
  await page.goto(second)
  await page.getByText('No trips yet').waitFor()
})
