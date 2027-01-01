// npm run seed (while npm run dev is running): a made-up family with two finished ski trips
// that the next ski list learns from.
// Log in as seed@example.com. Run again to start over. Laptop only: needs the development login code
import { STARTER } from '../src/engine/starter.ts'
import { suggest } from '../src/engine/suggest.ts'
import { addDays, today } from '../src/lib/format.ts'
import { fromSuggestion, fromTyped, tripInput } from '../src/lib/makeItems.ts'
import { login, ok, settings, uid } from '../tests/helpers.mjs'

const email = 'seed@example.com'
let user = await login(email)
if ((await ok(user, 'GET', '/me')).household) {
  await ok(user, 'DELETE', '/household')
  user = await login(email)
}
const people = [['Adult A', 'adult'], ['Adult B', 'adult'], ['Child C', 'child'], ['Child D', 'child']].map(([name, age_group]) => ({ id: uid(), name, age_group }))
await ok(user, 'POST', '/household', { name: 'Seed family', myName: people[0].name, personId: people[0].id })
for (const p of people.slice(1)) await ok(user, 'POST', '/people', p)
const shared = { person_id: null, suggested: null, origin: 'manual', rule_qty: null, packed: 1 }
for (const [n, ago] of [330, 40].entries()) {
  const start_date = addDays(today(), -ago)
  const trip = { id: uid(), name: n ? 'Ski weekend' : 'Winter holiday', trip_type: 'ski', start_date, end_date: addDays(start_date, 3), settings, people: people.map((p) => p.id) }
  const items = suggest(tripInput(trip, people), STARTER, [], []).map(fromSuggestion).map((i) => (i.state === 'list' ? { ...i, packed: 1 } : i))
  // So there is something to learn: waffle iron both times, hot chocolate once, no goggles for Child D, fewer T-shirts for Adult A
  items.push({ ...fromTyped('Waffle iron', null), ...shared })
  if (n) items.push({ ...fromTyped('Hot chocolate', null), ...shared })
  for (const i of items) {
    if (i.item_key === 'ski-goggles' && i.person_id === people[3].id) i.state = 'removed'
    if (i.item_key === 't-shirt' && i.person_id === people[0].id) i.qty = 2
  }
  await ok(user, 'POST', '/trips', { trip, items })
}
console.log(`Done. Log in as ${email}`)
