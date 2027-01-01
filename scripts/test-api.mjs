// npm run test:api: the server tests
import { runAll } from './serve.mjs'
await runAll(['tests/login.test.mjs', 'tests/api.test.mjs', 'tests/invited.test.mjs'], {
  root: '.test-state', firstPort: 8790, args: ['--test'],
  extra: { 'tests/invited.test.mjs': { SIGNUP: 'invited', ALLOWED_EMAILS: 'someone@example.com,owner@example.com' } },
})
