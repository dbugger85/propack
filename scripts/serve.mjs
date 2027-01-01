// Runs test files at the same time, each against its own server and throw-away database
import { spawn } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { migrate, startServer, waitFor } from './local.mjs'

// Own settings, with an empty email key, so a real one in .dev.vars is never used by the tests
const vars = { DEV: '1', AUTH_SECRET: 't'.repeat(40), RESEND_API_KEY: '' }

/** args: how node runs the file, e.g. ['--test']. extra: more settings for one file's server */
export async function runAll(files, { root, firstPort, args = [], extra = {} }) {
  rmSync(root, { recursive: true, force: true })
  mkdirSync(root)
  const results = await Promise.all(
    files.map(async (file, i) => {
      const state = `${root}/${i}`
      const port = firstPort + i
      migrate(state)
      const server = startServer({ state, port, vars: { ...vars, ...extra[file] }, quiet: true })
      let log = ''
      server.stdout.on('data', (d) => (log += d))
      server.stderr.on('data', (d) => (log += d))
      let status = 1
      try {
        await waitFor(`http://127.0.0.1:${port}/api/me`)
        status = await new Promise((done) => {
          spawn(process.execPath, [...args, file], {
            stdio: 'inherit',
            env: { ...process.env, BASE: `http://127.0.0.1:${port}`, DB_DIR: state },
          }).on('exit', (c) => done(c ?? 1))
        })
      } finally {
        server.kill()
        if (status !== 0) console.log(`--- server output, ${file} ---\n${log.slice(-3000)}`)
      }
      return status
    }),
  )
  process.exit(results.some((s) => s !== 0) ? 1 : 0)
}
