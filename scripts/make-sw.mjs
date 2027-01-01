// Part of npm run build: writes dist/sw.js, with the list of files that make up the app
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'

const files = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => `${f.parentPath}/${f.name}`.replaceAll('\\', '/').replace(/^dist\//, '/'))
  .filter((f) => !['/_headers', '/_redirects', '/sw.js'].includes(f))
  .sort()
const template = readFileSync('src/sw.template.js', 'utf8')
const hash = createHash('sha256').update(template)
for (const f of files) hash.update(f).update(readFileSync(`dist${f}`))
// The page is saved as «/»: Cloudflare sends /index.html on to /, and a browser refuses such a copy
const list = files.map((f) => (f === '/index.html' ? '/' : f))
writeFileSync('dist/sw.js', template.replace('__CACHE__', `propack-${hash.digest('hex').slice(0, 12)}`).replace('__FILES__', JSON.stringify(list)))
console.log(`✓ sw.js, ${list.length} files for offline use`)
