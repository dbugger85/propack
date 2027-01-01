// npm run seed (while npm run dev is running): a made-up family with two finished ski trips.
// Log in as seed@example.com. Run again to start over. Laptop only: needs the development login code
import { STARTER } from '../src/engine/starter.ts'
import { suggest } from '../src/engine/suggest.ts'
import { addDays, today } from '../src/lib/format.ts'
import { fromSuggestion, tripInput } from '../src/lib/makeItems.ts'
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
for (const ago of [330, 40]) {
  const start_date = addDays(today(), -ago)
  const trip = { id: uid(), name: `Ski trip ${ago} days ago`, trip_type: 'ski', start_date, end_date: addDays(start_date, 3), settings, people: people.map((p) => p.id) }
  const items = suggest(tripInput(trip, people), STARTER, [], []).map(fromSuggestion).map((i) => (i.state === 'list' ? { ...i, packed: 1 } : i))
  await ok(user, 'POST', '/trips', { trip, items })
}
console.log(`Done. Log in as ${email}`)
