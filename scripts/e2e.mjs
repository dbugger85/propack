// npm run e2e: the built app in a real browser (run npm run build first)
import { runAll } from './serve.mjs'
await runAll(['tests/e2e-list.mjs', 'tests/e2e-learning.mjs', 'tests/e2e-partner.mjs', 'tests/e2e-weather.mjs', 'tests/e2e-offline.mjs'], { root: '.test-state-e2e', firstPort: 8795 })
