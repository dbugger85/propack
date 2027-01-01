// What makes two items «the same item» across trips (docs/build.md 3.2). Pure
import type { StarterItem } from './types.ts'

export function normalise(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^\d+\s*[x×]?\s+/, '')
    .replace(/[\s.,;:!?]+$/, '')
}
/** The starter list's key when the name is known there, else «c:name» */
export function itemKey(name: string, starter: StarterItem[]): string {
  const n = normalise(name)
  const hit = starter.find((s) => normalise(s.name) === n || s.aliases?.some((a) => normalise(a) === n))
  return hit ? hit.key : `c:${n || name.trim().toLowerCase()}`
}
