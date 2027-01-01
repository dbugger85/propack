// The place search and the forecast, with a made-up weather service (LIVE_WEATHER=1 asks the real one)
import assert from 'node:assert/strict'
import { addDays, today } from '../src/lib/format.ts'
import { BASE, run } from './browser.mjs'
import { makeFamily } from './helpers.mjs'

const live = !!process.env.LIVE_WEATHER
await run('weather', async ({ page, context, shot, btn, radio, saved }) => {
  const fam = await makeFamily('weather')
  const [name, value] = fam.cookie.split('=')
  await context.addCookies([{ name, value, url: BASE }])
  await page.goto(`${BASE}/new`)
  await radio('Beach').click()
  assert.equal(await radio('Warm').getAttribute('aria-checked'), 'true')
  await page.getByLabel('From').fill(addDays(today(), 3))
  const where = page.getByLabel('Where to (optional)')
  await where.fill('Xqzztown')
  await btn('Get the weather forecast').click()
  await page.getByText('No place found').waitFor()
  await where.fill(live ? 'Hemsedal' : 'Rainytown')
  await btn('Get the weather forecast').click()
  await page.getByRole('list', { name: 'Places' }).getByRole('button').first().click()
  await page.getByText(/^Forecast: .+°C/).waitFor()
  await shot(live ? '40-live-weather' : '40-place', true)
  if (live) return console.log(await page.getByText(/^Forecast: /).innerText())
  // The forecast chooses, until the user does
  assert.equal(await radio('Mild').getAttribute('aria-checked'), 'true')
  await radio('Cold').click()
  await radio('City').click()
  assert.equal(await radio('Cold').getAttribute('aria-checked'), 'true')
  await btn('Make the list').click()
  await page.getByText(/^0 of \d+ packed$/).waitFor()
  await page.getByText('Forecast: 10 to 15 °C, rain on 1 day').waitFor()
  const jackets = page.getByRole('checkbox', { name: 'Rain jacket', exact: true })
  assert.equal(await jackets.count(), 0)
  await shot('41-rain')
  await btn('Add rain jackets').click()
  await jackets.nth(3).waitFor()
  assert.equal(await btn('Add rain jackets').count(), 0)
  await saved()

  // Too far ahead: no forecast, and the page says when it comes
  await page.goto(page.url() + '/edit')
  await page.getByText(/^Forecast: /).waitFor()
  await page.getByLabel('From').fill(addDays(today(), 40))
  await page.getByText('The forecast shows here and on the list').waitFor()
  await btn('Save').click()
  await page.getByText(/^0 of \d+ packed$/).waitFor()
  await jackets.first().waitFor()
  assert.equal(await page.getByText(/^Forecast: /).count(), 0)
})
