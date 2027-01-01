import { useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useConfirm } from '../components/Confirm'
import { NoInternet } from '../components/Guards'
import { OfflineNote } from '../components/SyncLine'
import { DateFields, SettingsFields, WhoField } from '../components/TripFields'
import { PlaceField, PlaceWeather, useForecast } from '../components/Weather'
import { Button, Card, ErrorBox, Field, Input, Loading, Notice, Page, TopBar } from '../components/ui'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { errorText } from '../lib/errors'
import { kindOf } from '../lib/kinds'
import { suggestFor } from '../lib/learning'
import { fromSuggestion, tripInput } from '../lib/makeItems'
import type { ItemRow, Trip } from '../lib/types'
import { sendItems } from '../sync/sendItems'
import { useTrip } from '../sync/useTrip'

export default function EditTripPage() {
  const { id = '' } = useParams()
  const { trip, items, loadError, reload, listChanged } = useTrip(id)
  const back = `/trip/${id}`
  if (!trip) {
    if (!loadError) return <Loading title="Edit trip" back={back} />
    return (
      <>
        <TopBar title="Edit trip" back="/" />
        {loadError === 'gone' ? <Page><Notice>This trip is no longer available</Notice></Page> : <NoInternet retry={() => void reload()} />}
      </>
    )
  }
  return <Form key={id} trip={trip} items={items} back={back} onSaved={() => { listChanged(); return reload() }} />
}

function Form({ trip, items, back, onSaved }: { trip: Trip; items: ItemRow[]; back: string; onSaved: () => Promise<void> }) {
  const go = useNavigate()
  const ask = useConfirm()
  const { people, household } = useAuth()
  const [name, setName] = useState(trip.name)
  const [start, setStart] = useState(trip.start_date)
  const [end, setEnd] = useState(trip.end_date)
  const [settings, setSettings] = useState(trip.settings)
  const f = useForecast(settings.place, start, end)
  const was = people.filter((p) => trip.people.includes(p.id)).map((p) => p.id)
  const [who, setWho] = useState(was)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const made = useRef<Record<string, ItemRow[]>>({})

  async function save() {
    for (const p of people.filter((p) => was.includes(p.id) && !who.includes(p.id))) {
      const n = items.filter((i) => i.person_id === p.id && i.state === 'list').length
      if (n && !(await ask(`Remove ${p.name} and their ${n} ${n === 1 ? 'item' : 'items'} from this trip?`, { confirm: 'Remove', danger: true }))) return
    }
    setBusy(true)
    setError('')
    try {
      const next = { name: name.trim(), start_date: start, end_date: end, settings, people: people.filter((p) => who.includes(p.id)).map((p) => p.id) }
      // New people get their items first. Trying again after a lost connection sends the same rows with the
      // same ids, which is harmless, so nobody gets double
      const input = tripInput({ trip_type: trip.trip_type, kind: kindOf(household, trip).own ? trip.kind : null, ...next }, people.filter((p) => who.includes(p.id)))
      for (const p of who.filter((p) => !was.includes(p) && !items.some((i) => i.person_id === p))) {
        made.current[p] ??= suggestFor(input, (await api.history()).trips, household!, trip.id).filter((s) => s.personId === p).map(fromSuggestion)
        await sendItems(trip.id, made.current[p])
      }
      await api.updateTrip(trip.id, next)
      await onSaved()
      void go(back, { replace: true })
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }
  return (
    <>
      <TopBar title="Edit trip" back={back} />
      <Page>
        <OfflineNote />
        <Card className="space-y-4">
          <Field label="Name"><Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></Field>
          <DateFields start={start} end={end} onChange={(s, e) => { setStart(s); setEnd(e) }} />
          <PlaceField value={settings} onChange={(p) => setSettings((s) => ({ ...s, ...p }))} />
          <PlaceWeather place={settings.place} f={f} start={start} />
        </Card>
        <Card className="space-y-3">
          <h2 className="font-semibold">Who is coming?</h2>
          <WhoField people={people} chosen={who} onChange={setWho} />
        </Card>
        <Card><SettingsFields value={settings} onChange={setSettings} /></Card>
        <p className="text-sm text-muted">Changing dates, weather or extras does not change the list. New people get their own suggestions</p>
        <ErrorBox>{error}</ErrorBox>
        <Button className="w-full" disabled={busy || !name.trim() || !start || !end || end < start || !who.length} onClick={() => void save()}>
          {busy ? 'Saving …' : 'Save'}
        </Button>
      </Page>
    </>
  )
}
