import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { KindChips } from '../components/KindChips'
import { OfflineNote } from '../components/SyncLine'
import { DateFields, SettingsFields, WhoField } from '../components/TripFields'
import { Button, Card, ErrorBox, Field, Input, Page, TopBar } from '../components/ui'
import { PlaceField, PlaceWeather, useForecast } from '../components/Weather'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { errorText } from '../lib/errors'
import { addDays, shortDate, today } from '../lib/format'
import { newId } from '../lib/id'
import { findKind, tripFields, type Kind } from '../lib/kinds'
import { suggestFor } from '../lib/learning'
import { fromSuggestion, tripInput } from '../lib/makeItems'
import type { ItemRow, TripSettings } from '../lib/types'
import { useSync } from '../sync/SyncProvider'
import { autoClimate } from '../lib/weather'

const nextFriday = () => {
  const t = today()
  return addDays(t, (5 - new Date(`${t}T00:00:00Z`).getUTCDay() + 7) % 7 || 7)
}
function autoName(kind: Kind | null, start: string) {
  if (!kind || !start) return ''
  return `${kind.named || kind.id === 'family' || kind.id === 'tournament' ? kind.name : `${kind.name} trip`}, ${shortDate(start)}`
}

export default function NewTripPage() {
  const go = useNavigate()
  const sync = useSync()
  const { people, household } = useAuth()
  const [kindId, setKindId] = useState('')
  const kind = kindId ? findKind(household, kindId) : null
  const type = kind?.base ?? null
  const [start, setStart] = useState(nextFriday)
  const [end, setEnd] = useState(() => addDays(nextFriday(), 2))
  const [who, setWho] = useState(() => people.map((p) => p.id))
  const [chosen, setSettings] = useState<TripSettings>({
    climate: 'mild', flying: false, driving: false, swimming: false, laundry: false, abroad: false, destination: '',
  })
  const [weatherChosen, setWeatherChosen] = useState(false)
  const f = useForecast(chosen.place, start, end)
  // The user's own choice always wins
  const settings: TripSettings = weatherChosen ? chosen : { ...chosen, climate: autoClimate(type, f) }
  const [ownName, setOwnName] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // The same choices sent again (bad connection) keep the same ids, so a trip is never made twice
  const last = useRef<{ key: string; trip: Parameters<typeof api.createTrip>[0]; items: ItemRow[] } | null>(null)

  const name = ownName ?? autoName(kind, start)
  const coming = people.filter((p) => who.includes(p.id))
  const ready = type && start && end && end >= start && coming.length > 0 && name.trim()

  async function make() {
    if (!kind || !household) return
    setBusy(true)
    setError('')
    const t = { name: name.trim(), ...tripFields(kind), start_date: start, end_date: end, settings, people: coming.map((p) => p.id) }
    const key = JSON.stringify(t)
    try {
      if (last.current?.key !== key) {
        const past = (await api.history()).trips
        last.current = { key, trip: { id: newId(), ...t }, items: suggestFor(tripInput(t, coming), past, household).map(fromSuggestion) }
      }
      const { id } = await api.createTrip(last.current.trip, last.current.items)
      sync?.listChanged()
      void go(`/trip/${id}`, { replace: true })
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }
  return (
    <>
      <TopBar title="New trip" back="/" />
      <Page>
        <OfflineNote />
        <Card className="space-y-3">
          <h2 className="font-semibold">What kind of trip?</h2>
          <KindChips big value={kindId} onChange={setKindId} />
          <Link to="/kinds" state={{ back: '/new' }} className="inline-flex min-h-11 items-center font-semibold text-brand">Make or edit kinds of trips</Link>
        </Card>
        <Card className="space-y-3">
          <h2 className="font-semibold">When?</h2>
          <DateFields start={start} end={end} onChange={(s, e) => { setStart(s); setEnd(e) }} />
        </Card>
        <Card className="space-y-3">
          <PlaceField value={settings} onChange={(p) => setSettings((s) => ({ ...s, ...p }))} />
          <PlaceWeather place={settings.place} f={f} start={start} />
        </Card>
        <Card className="space-y-3">
          <h2 className="font-semibold">Who is coming?</h2>
          <WhoField people={people} chosen={who} onChange={setWho} />
        </Card>
        <Card>
          <SettingsFields value={settings} onChange={(s) => { if (s.climate !== settings.climate) setWeatherChosen(true); setSettings(s) }} />
        </Card>
        <Card>
          <Field label="Name of the trip">
            <Input value={name} maxLength={60} placeholder="Choose the kind of trip first" onChange={(e) => setOwnName(e.target.value)} />
          </Field>
        </Card>
        <ErrorBox>{error}</ErrorBox>
        <Button className="w-full" disabled={!ready || busy} onClick={() => void make()}>{busy ? 'Making the list …' : 'Make the list'}</Button>
      </Page>
    </>
  )
}
