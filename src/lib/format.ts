// Dates are «YYYY-MM-DD» texts. Shown as «12 Feb 2027»
const at = (d: string) => new Date(`${d}T00:00:00Z`)
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Today on this phone's clock */
export function today(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
export function addDays(d: string, n: number): string {
  return new Date(at(d).getTime() + n * 86_400_000).toISOString().slice(0, 10)
}
export const nightsBetween = (start: string, end: string) => Math.round((at(end).getTime() - at(start).getTime()) / 86_400_000)
export const shortDate = (d: string) => `${at(d).getUTCDate()} ${MONTHS[at(d).getUTCMonth()]}`
export const longDate = (d: string) => `${shortDate(d)} ${at(d).getUTCFullYear()}`
/** «12–14 Feb 2027», «30 Jan – 2 Feb 2027» */
export function dateRange(start: string, end: string): string {
  if (start === end) return longDate(start)
  if (start.slice(0, 7) === end.slice(0, 7)) return `${at(start).getUTCDate()}–${longDate(end)}`
  return start.slice(0, 4) === end.slice(0, 4) ? `${shortDate(start)} – ${longDate(end)}` : `${longDate(start)} – ${longDate(end)}`
}
