// npm run test:api: the server tests
import { runAll } from './serve.mjs'
await runAll(['tests/login.test.mjs', 'tests/api.test.mjs'], { root: '.test-state', firstPort: 8790, args: ['--test'] })
