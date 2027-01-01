// Starts the server part (functions/ + a local database) on the laptop. Used by dev.mjs and test-api.mjs
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'

const wrangler = 'node_modules/.bin/wrangler'
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }

export function migrate(state) {
  const r = spawnSync(wrangler, ['d1', 'migrations', 'apply', 'propack', '--local', '--persist-to', state], { env, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`The database could not be made:\n${r.stdout}\n${r.stderr}`)
}
export function startServer({ state, port, vars = {}, quiet = false }) {
  // wrangler needs the folder, also before the first build
  if (!existsSync('dist')) {
    mkdirSync('dist')
    writeFileSync('dist/index.html', 'Run npm run build first')
  }
  const args = ['pages', 'dev', 'dist', '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', String(port + 1000), '--persist-to', state]
  // «pages dev» ignores --env-file (4.177), but these win over .dev.vars
  for (const [k, v] of Object.entries(vars)) args.push('-b', `${k}=${v}`)
  return spawn(wrangler, args, { env, stdio: quiet ? ['ignore', 'pipe', 'pipe'] : ['ignore', 'inherit', 'inherit'] })
}
export async function waitFor(url, ms = 40_000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    try {
      await fetch(url)
      return
    } catch {
      await new Promise((r) => setTimeout(r, 200))
    }
  }
  throw new Error(`No answer from ${url}`)
}
