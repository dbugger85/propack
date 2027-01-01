// npm run e2e: the built app on a throw-away server, driven by a real browser
import { spawn } from 'node:child_process'
import { rmSync } from 'node:fs'
import { migrate, startServer, waitFor } from './local.mjs'

const state = '.test-state-e2e'
rmSync(state, { recursive: true, force: true })
migrate(state)
const server = startServer({ state, port: 8795, vars: { DEV: '1', AUTH_SECRET: 'e'.repeat(40), RESEND_API_KEY: '' }, quiet: true })
let log = ''
server.stdout.on('data', (d) => (log += d))
server.stderr.on('data', (d) => (log += d))
await waitFor('http://127.0.0.1:8795/api/me')
const code = await new Promise((done) =>
  spawn(process.execPath, ['tests/e2e.mjs'], { stdio: 'inherit', env: { ...process.env, BASE: 'http://127.0.0.1:8795' } }).on('exit', done))
server.kill()
if (code) console.log(log.slice(-2500))
process.exit(code ?? 1)
