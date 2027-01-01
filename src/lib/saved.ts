// What one user's lists leave on this phone: «propack:<email>:<name>» in localStorage (docs/build.md 5.2)
export interface Saved {
  key: (name: string) => string
  read: <T>(name: string) => T | null
  /** false = it could not be stored (full, or blocked by the browser) */
  write: (name: string, data: unknown) => boolean
  remove: (name: string) => void
  /** Names that start with this */
  names: (start: string) => string[]
}
/** Raise it when the stored shape changes: older copies are then ignored and fetched again */
const V = 1

export function createSaved(storage: () => Storage, email: string): Saved {
  const pre = `propack:${email}:`
  return {
    key: (name) => pre + name,
    read(name) {
      try {
        const s = JSON.parse(storage().getItem(pre + name) ?? 'null')
        return s?.v === V ? s.data : null
      } catch {
        return null
      }
    },
    write(name, data) {
      try {
        storage().setItem(pre + name, JSON.stringify({ v: V, data }))
        return true
      } catch {
        return false
      }
    },
    remove(name) {
      try {
        storage().removeItem(pre + name)
      } catch {
        // blocked: nothing was stored either
      }
    },
    names(start) {
      try {
        return Object.keys(storage()).filter((k) => k.startsWith(pre + start)).map((k) => k.slice(pre.length))
      } catch {
        return []
      }
    },
  }
}
// Asked for each time: when the browser blocks storage, even touching «localStorage» fails
export const savedFor = (email: string) => createSaved(() => localStorage, email)
