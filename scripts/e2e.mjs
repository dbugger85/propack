// npm run e2e: the built app in a real browser (run npm run build first). One part only: npm run e2e offline
import { runAll } from './serve.mjs'
const all = ['list', 'learning', 'partner', 'weather', 'offline', 'friend', 'kinds']
const only = process.argv.slice(2)
await runAll((only.length ? only : all).map((n) => `tests/e2e-${n}.mjs`), { root: '.test-state-e2e', firstPort: 8795 })
