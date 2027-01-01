// npm run dev: the app (Vite, port 5173) and the server part (wrangler, port 8788) together
import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { migrate, startServer, waitFor } from './local.mjs'

if (!existsSync('.dev.vars')) writeFileSync('.dev.vars', `DEV=1\nAUTH_SECRET=${randomBytes(32).toString('hex')}\n`)
const state = '.wrangler/state'
migrate(state)
const server = startServer({ state, port: 8788 })
await waitFor('http://127.0.0.1:8788/api/me')
const vite = spawn('node_modules/.bin/vite', ['--host'], { stdio: 'inherit' })
const stop = () => {
  server.kill()
  vite.kill()
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
server.on('exit', () => vite.kill())
vite.on('exit', () => server.kill())
