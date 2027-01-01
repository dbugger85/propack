// npm run test:api: the server tests. Each file gets its own server and throw-away database, all at once
import { spawn } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { migrate, startServer, waitFor } from './local.mjs'

const files = ['tests/login.test.mjs', 'tests/api.test.mjs']
// Own settings, with an empty email key, so a real one in .dev.vars is never used by the tests
const vars = { DEV: '1', AUTH_SECRET: 't'.repeat(40), RESEND_API_KEY: '' }
const root = '.test-state'
rmSync(root, { recursive: true, force: true })
mkdirSync(root)

async function run(file, i) {
  const state = `${root}/${i}`
  const port = 8790 + i
  migrate(state)
  const server = startServer({ state, port, vars, quiet: true })
  let log = ''
  server.stdout.on('data', (d) => (log += d))
  server.stderr.on('data', (d) => (log += d))
  let status = 1
  try {
    await waitFor(`http://127.0.0.1:${port}/api/me`)
    status = await new Promise((done) => {
      spawn(process.execPath, ['--test', file], {
        stdio: 'inherit',
        env: { ...process.env, BASE: `http://127.0.0.1:${port}`, DB_DIR: state },
      }).on('exit', (c) => done(c ?? 1))
    })
  } finally {
    server.kill()
    if (status !== 0) console.log(`--- server output, ${file} ---\n${log.slice(-4000)}`)
  }
  return status
}
const results = await Promise.all(files.map(run))
process.exit(results.some((s) => s !== 0) ? 1 : 0)
