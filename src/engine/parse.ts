// Reads a pasted old list, one item per line. Pure
import { normalise } from './keys.ts'

export function parsePastedList(text: string): { name: string; qty: number }[] {
  const out = new Map<string, { name: string; qty: number }>()
  for (const line of text.split(/\r?\n/)) {
    let s = line
      .replace(/^[\s>]*(?:[-–—*•·◦▪‣○●☐☑☒✓✔✗✘]|\[[ xX]?\]|\d+[.)](?=\s))\s*/u, '') // bullets, ticks, «1.»
      .replace(/^(?:\[[ xX]?\]|[☐☑☒✓✔])\s*/u, '') // «- [x] »
      .replace(/\s+/g, ' ')
      .trim()
    if (/:$/.test(s)) continue // a heading such as «Clothes:»
    let qty = 1
    const before = s.match(/^(\d{1,2})\s*[x×]?\s+(?=\S)/i) ?? s.match(/^(\d{1,2})[x×](?=\S)/i)
    const after = s.match(/\s*(?:[x×]\s*(\d{1,2})|\((\d{1,2})\))$/i)
    if (before) [qty, s] = [Number(before[1]), s.slice(before[0].length)]
    else if (after) [qty, s] = [Number(after[1] ?? after[2]), s.slice(0, after.index)]
    s = s.replace(/[\s.,;]+$/, '').slice(0, 60).trim()
    if (!/\p{L}/u.test(s)) continue
    const key = normalise(s)
    if (!out.has(key)) out.set(key, { name: s[0].toUpperCase() + s.slice(1), qty: Math.min(99, Math.max(1, qty)) })
  }
  return [...out.values()]
}
