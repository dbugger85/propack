// The owner's rules for texts: no browser dialogs, no full stop at the end, no «+» before labels
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

const files = (d: string): string[] =>
  readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(d, f.name)) : /\.tsx?$/.test(f.name) ? [join(d, f.name)] : []))

test('texts follow the house rules', () => {
  const wrong: string[] = []
  for (const f of files('src')) {
    const code = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"])\/\/.*$/gm, '$1')
    code.split('\n').forEach((line, i) => {
      const at = `${f}:${i + 1} ${line.trim()}`
      if (/(^|[^.\w])(window\.)?(alert|confirm|prompt)\(/.test(line)) wrong.push(`browser dialog: ${at}`)
      // «word word.» at the end of a string or of text between tags
      if (/[a-z] [^'"`<>]*[a-z]\.(['"`]|<\/|\s*$)/i.test(line) && !/^\s*import|\bfrom '/.test(line)) wrong.push(`full stop: ${at}`)
      if (/['">]\s*\+\s?[A-Z]/.test(line)) wrong.push(`plus sign: ${at}`)
    })
  }
  assert.deepEqual(wrong, [])
})
