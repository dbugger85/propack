import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { AddItem } from '../components/AddItem'
import { Chips } from '../components/Chips'
import { NoInternet } from '../components/Guards'
import { SyncLine } from '../components/SyncLine'
import { Button, Card, ErrorBox, Loading, Notice, Page, TopBar } from '../components/ui'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { errorText } from '../lib/errors'
import { fromTyped } from '../lib/makeItems'
import type { ItemRow } from '../lib/types'
import { useTrip } from '../sync/useTrip'

const SHARED = 'shared'

/** One minute after a trip: what was not used, and what was missed */
export default function ReviewPage() {
  const { id = '' } = useParams()
  const go = useNavigate()
  const { people } = useAuth()
  const { trip, items, loadError, saving, addItems, patchItem, reload, listChanged } = useTrip(id)
  const [who, setWho] = useState(SHARED)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const back = `/trip/${id}`

  if (!trip) {
    if (!loadError) return <Loading title="After the trip" back={back} />
    return (
      <>
        <TopBar title="After the trip" back="/" />
        {loadError === 'gone' ? <Page><Notice>This trip is no longer available</Notice></Page> : <NoInternet retry={() => void reload()}>Open this trip once with internet, then it works offline too</NoInternet>}
      </>
    )
  }
  const brought = items.filter((i) => i.state === 'list' && i.origin !== 'review')
  const missed = items.filter((i) => i.review === 'missed')
  const coming = people.filter((p) => trip.people.includes(p.id) || items.some((i) => i.person_id === p.id))
  const sections = [...coming.map((p) => ({ id: p.id as string | null, name: p.name })), { id: null, name: 'Shared' }]
  const nameOf = (i: ItemRow) => sections.find((s) => s.id === i.person_id)?.name ?? 'Shared'

  function addMissed(text: string) {
    const row = { ...fromTyped(text, who === SHARED ? null : who), origin: 'review' as const, review: 'missed' as const }
    // Offered or removed before the trip, and missed after all: mark that one
    const old = items.find((i) => i.person_id === row.person_id && i.item_key === row.item_key && i.state !== 'list')
    if (old) patchItem(old.id, { review: 'missed' })
    else if (!missed.some((i) => i.person_id === row.person_id && i.item_key === row.item_key)) addItems([row])
  }
  async function done() {
    setBusy(true)
    setError('')
    try {
      await api.updateTrip(id, { reviewed: true })
      listChanged()
      void go('/', { replace: true })
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }
  return (
    <>
      <TopBar title="After the trip" back={back} />
      <Page>
        <p>This makes your next list better. Skip what you don't remember</p>
        <Card className="space-y-3">
          <h2 className="text-lg font-bold">Did you miss anything?</h2>
          <Chips label="Who missed it" options={sections.map((s) => ({ value: s.id ?? SHARED, label: s.name }))} isOn={(v) => v === who} onTap={setWho} />
          {missed.length > 0 && (
            <ul className="divide-y divide-line/70">
              {missed.map((i) => (
                <li key={i.id} className="flex min-h-12 items-center justify-between gap-3">
                  <span className="min-w-0 break-words">{i.name} <span className="text-sm text-muted">· {nameOf(i)}</span></span>
                  {/* Taken back: a row made here is removed in a way that teaches nothing about the trip */}
                  <button
                    type="button" aria-label={`Take back ${i.name}`} className="min-h-11 shrink-0 px-2 font-semibold text-brand"
                    onClick={() => patchItem(i.id, i.origin === 'review' ? { review: null, state: 'maybe' } : { review: null })}
                  >
                    Take back
                  </button>
                </li>
              ))}
            </ul>
          )}
          <AddItem label="Add something you missed" placeholder="What did you miss?" onAdd={addMissed} />
        </Card>
        <h2 className="pt-2 text-lg font-bold">Tap what you did not use</h2>
        {sections.map((s) => {
          const mine = brought.filter((i) => i.person_id === s.id)
          if (!mine.length) return null
          return (
            <Card key={s.id ?? SHARED} className="space-y-3">
              <h3 className="font-display text-2xl uppercase tracking-wide break-words">{s.name}</h3>
              <div className="flex flex-wrap gap-2">
                {mine.map((i) => {
                  const off = i.review === 'not_used'
                  return (
                    <button
                      key={i.id} type="button" aria-pressed={off} onClick={() => patchItem(i.id, { review: off ? null : 'not_used' })}
                      className={`min-h-11 max-w-full rounded-full px-4 text-sm font-semibold break-words ${off ? 'bg-amber-100 text-amber-900 line-through' : 'bg-white ring-1 ring-line'}`}
                    >
                      {i.name}
                    </button>
                  )
                })}
              </div>
            </Card>
          )
        })}
        <ErrorBox>{error}</ErrorBox>
        <SyncLine />
        <Button className="w-full" disabled={busy || saving} onClick={() => void done()}>{busy ? 'Saving …' : 'Done'}</Button>
      </Page>
    </>
  )
}
