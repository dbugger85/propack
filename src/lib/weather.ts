// Weather from Open-Meteo: free, no key. The phone asks it directly and sends only the place and the dates
import type { Climate, TripType } from '../engine/types.ts'
import { addDays, today } from './format.ts'
import type { Place } from './types.ts'

export interface FoundPlace extends Place {
  name: string
  /** «Buskerud, Norway» */
  where: string
}
export interface Forecast {
  low: number
  high: number
  climate: Climate
  rainDays: number
  snowDays: number
  /** Days of the trip it covers, and the days left of the trip */
  days: number
  of: number
}
/** Later days are often empty in the answer */
const DAYS_AHEAD = 14

async function get(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000), credentials: 'omit' })
  if (!res.ok) throw new Error(`weather ${res.status}`)
  return res.json()
}

export async function findPlaces(name: string): Promise<FoundPlace[]> {
  const q = new URLSearchParams({ name: name.trim(), count: '5', language: 'en', format: 'json' })
  const r = (await get(`https://geocoding-api.open-meteo.com/v1/search?${q}`)) as {
    results?: { name: string; admin1?: string; country?: string; latitude: number; longitude: number }[]
  }
  const round = (x: number) => Math.round(x * 100) / 100 // about 1 km is plenty
  return (r.results ?? []).map((p) => ({
    name: p.name.slice(0, 80), where: [p.admin1, p.country].filter(Boolean).join(', '), lat: round(p.latitude), lon: round(p.longitude),
  }))
}

/** The part of the trip a forecast can cover, or null when it is over or too far ahead */
export function forecastDates(start: string, end: string, now: string): { from: string; to: string } | null {
  const from = start > now ? start : now
  const last = addDays(now, DAYS_AHEAD)
  const to = end < last ? end : last
  return start && end && from <= to ? { from, to } : null
}

type Numbers = (number | null)[]
export interface Daily {
  temperature_2m_max: Numbers
  temperature_2m_min: Numbers
  rain_sum: Numbers
  showers_sum: Numbers
  snowfall_sum: Numbers
}
export function summarise(d: Daily, of: number): Forecast | null {
  const days = d.temperature_2m_max.flatMap((max, i) => {
    const min = d.temperature_2m_min[i]
    return max === null || min === null ? [] : [{ max, min, rain: (d.rain_sum[i] ?? 0) + (d.showers_sum[i] ?? 0), snow: d.snowfall_sum[i] ?? 0 }]
  })
  if (!days.length) return null
  const average = days.reduce((n, x) => n + x.max, 0) / days.length
  return {
    low: Math.round(Math.min(...days.map((x) => x.min))) + 0, // + 0 turns -0 into 0
    high: Math.round(Math.max(...days.map((x) => x.max))) + 0,
    climate: average >= 22 ? 'warm' : average <= 8 ? 'cold' : 'mild',
    rainDays: days.filter((x) => x.rain >= 1).length, // mm
    snowDays: days.filter((x) => x.snow >= 1).length, // cm
    days: days.length, of,
  }
}

const asked = new Map<string, Promise<Forecast | null>>()
/** null = nothing to show (too early, over, or no answer): the app works the same without it */
export function forecast(place: Place, start: string, end: string): Promise<Forecast | null> {
  const now = today()
  const dates = forecastDates(start, end, now)
  if (!dates) return Promise.resolve(null)
  const q = new URLSearchParams({
    latitude: String(place.lat), longitude: String(place.lon), timezone: 'auto', start_date: dates.from, end_date: dates.to,
    daily: 'temperature_2m_max,temperature_2m_min,rain_sum,showers_sum,snowfall_sum',
  })
  // Asked once an hour at most for the same trip
  const key = `${q}|${end}|${Math.floor(Date.now() / 3_600_000)}`
  let answer = asked.get(key)
  if (!answer) {
    const of = Math.round((Date.parse(end) - Date.parse(dates.from)) / 86_400_000) + 1
    answer = get(`https://api.open-meteo.com/v1/forecast?${q}`).then(
      (r) => summarise((r as { daily: Daily }).daily, of),
    ).catch(() => { asked.delete(key); return null })
    asked.set(key, answer)
  }
  return answer
}

/** Warm, mild or cold when the user has not chosen. Ski stays cold: the slopes are colder than the village */
export function autoClimate(type: TripType | null, f: Forecast | null): Climate {
  if (type === 'ski') return 'cold'
  return f?.climate ?? (type === 'beach' ? 'warm' : 'mild')
}

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`
/** «−9 to 3 °C, rain on 2 days» */
export function forecastText(f: Forecast): string {
  const t = (n: number) => String(n).replace('-', '−')
  return [
    `${t(f.low)} to ${t(f.high)} °C`,
    ...(f.rainDays ? [`rain on ${days(f.rainDays)}`] : []),
    ...(f.snowDays ? [`snow on ${days(f.snowDays)}`] : []),
    ...(!f.rainDays && !f.snowDays ? ['dry'] : []),
  ].join(', ') + (f.days < f.of ? ` (first ${days(f.days)})` : '')
}
