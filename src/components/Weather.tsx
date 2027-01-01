import { type ReactNode, useEffect, useState } from 'react'
import type { Place, TripSettings } from '../lib/types'
import { findPlaces, forecast, forecastText, type Forecast, type FoundPlace } from '../lib/weather'
import { Button, ErrorBox, Field, Input } from './ui'

export function useForecast(place: Place | null | undefined, start: string, end: string): Forecast | null {
  const key = place ? `${place.lat},${place.lon},${start},${end}` : ''
  const [got, setGot] = useState<{ key: string; f: Forecast | null } | null>(null)
  const lat = place?.lat
  const lon = place?.lon
  useEffect(() => {
    if (lat === undefined || lon === undefined || !start || !end || end < start) return
    let on = true
    void forecast({ lat, lon }, start, end).then((f) => { if (on) setGot({ key, f }) })
    return () => { on = false }
  }, [key, lat, lon, start, end])
  return got && got.key === key ? got.f : null
}

/** The forecast in one line, with the credit Open-Meteo asks for */
export function ForecastLine({ f, children }: { f: Forecast; children?: ReactNode }) {
  return (
    <div className="space-y-2 rounded-xl bg-brand-soft px-3 py-2">
      <p className="font-semibold">Forecast: {forecastText(f)}</p>
      {children}
      <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-xs text-muted underline">Weather data by Open-Meteo</a>
    </div>
  )
}

/** Where to. Free text is fine; finding the place is what gives a forecast */
export function PlaceField({ value, onChange }: { value: TripSettings; onChange: (v: Pick<TripSettings, 'destination' | 'place'>) => void }) {
  const [found, setFound] = useState<FoundPlace[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const text = value.destination

  async function find() {
    setBusy(true)
    setError('')
    setFound(null)
    try {
      setFound(await findPlaces(text))
    } catch {
      setError('Could not look up the place. You can go on without the forecast')
    }
    setBusy(false)
  }
  return (
    <div className="space-y-2">
      <Field label="Where to (optional)">
        <Input
          value={text} maxLength={80} placeholder="Town or place" enterKeyHint="search"
          onChange={(e) => { setFound(null); setError(''); onChange({ destination: e.target.value, place: null }) }}
          onKeyDown={(e) => { if (e.key === 'Enter' && text.trim().length > 1 && !busy) void find() }}
        />
      </Field>
      {!value.place && !found?.length && text.trim().length > 1 && (
        <Button variant="secondary" className="w-full" disabled={busy} onClick={() => void find()}>{busy ? 'Looking …' : 'Get the weather forecast'}</Button>
      )}
      {found && !value.place && (found.length ? (
        <ul className="divide-y divide-line/70" aria-label="Places">
          {found.map((p) => (
            <li key={`${p.lat},${p.lon},${p.name}`}>
              <button
                type="button" className="min-h-12 w-full py-1 text-left"
                onClick={() => { setFound(null); onChange({ destination: p.name, place: { lat: p.lat, lon: p.lon } }) }}
              >
                <span className="font-semibold text-brand">{p.name}</span> <span className="text-sm text-muted">{p.where}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted">No place found. Try the nearest town</p>)}
      <ErrorBox>{error}</ErrorBox>
    </div>
  )
}
/** Under the place: the forecast, or when it comes */
export function PlaceWeather({ place, f, start }: { place: Place | null | undefined; f: Forecast | null; start: string }) {
  if (!place) return null
  if (f) return <ForecastLine f={f} />
  return start ? <p className="text-sm text-muted">The forecast shows here and on the list when the trip is less than two weeks away</p> : null
}
