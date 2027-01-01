import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Chips } from '../components/Chips'
import { useConfirm } from '../components/Confirm'
import { OfflineNote } from '../components/SyncLine'
import { Button, Card, ErrorBox, Notice, Page, TextArea, TopBar } from '../components/ui'
import { parsePastedList } from '../engine/parse'
import { STARTER } from '../engine/starter'
import type { TripType } from '../engine/types'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { errorText } from '../lib/errors'
import { longDate, today } from '../lib/format'
import { newId } from '../lib/id'
import { options, TRIP_TYPE_LABEL } from '../lib/labels'
import { fromTyped } from '../lib/makeItems'
import type { ItemRow, TripSummary } from '../lib/types'

const SHARED = 'shared'

/** An old list from Notes or a message, so the app knows the family from the start */
export default function ImportPage() {
  const { people } = useAuth()
  const ask = useConfirm()
  const [text, setText] = useState('')
  const [type, setType] = useState<TripType | null>(null)
  const [who, setWho] = useState(SHARED)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [lists, setLists] = useState<TripSummary[]>([])
  const last = useRef<{ key: string; id: string; items: ItemRow[] } | null>(null)

  const load = useCallback(async () => {
    try {
      setLists((await api.trips()).trips.filter((t) => t.imported).reverse())
    } catch {
      // the form still works; saving tells if there is no internet
    }
  }, [])
  useEffect(() => void load(), [load])

  const found = useMemo(() => parsePastedList(text), [text])
  const whoName = people.find((p) => p.id === who)?.name

  async function save() {
    if (!type) return
    setBusy(true)
    setError('')
    const key = JSON.stringify([text, type, who])
    if (last.current?.key !== key)
      last.current = {
        key, id: newId(),
        items: found.map((f) => {
          const row = fromTyped(f.name, who === SHARED ? null : who)
          // Things the app knows as shared (passports, tent) stay shared, also from one person's list
          const shared = STARTER.find((s) => s.key === row.item_key)?.scope === 'shared'
          return { ...row, qty: f.qty, person_id: shared ? null : row.person_id, packed: 1, origin: 'import' }
        }),
      }
    try {
      const day = today()
      await api.createTrip(
        {
          id: last.current.id, name: `${TRIP_TYPE_LABEL[type]}: ${whoName ?? 'Shared'}`, trip_type: type, start_date: day, end_date: day, imported: true,
          people: people.map((p) => p.id),
          settings: { climate: 'mild', flying: false, driving: false, swimming: false, laundry: false, abroad: false, destination: '' },
        },
        last.current.items,
      )
      setSaved(`Saved. You will see these ${last.current.items.length} things the next time you make a list for that kind of trip`)
      setText('')
      last.current = null
      void load()
    } catch (e) {
      setError(errorText(e))
    }
    setBusy(false)
  }
  async function remove(t: TripSummary) {
    if (!(await ask(`Delete this old list? The app forgets what it learned from it`, { confirm: 'Delete', danger: true }))) return
    try {
      await api.deleteTrip(t.id)
      await load()
    } catch (e) {
      setError(errorText(e))
    }
  }
  return (
    <>
      <TopBar title="Paste an old list" back="/settings" />
      <Page>
        <OfflineNote />
        <p>Have a packing list in Notes or a message? Paste it here, and the app learns what you bring</p>
        {saved && <p className="rounded-xl bg-green-100 p-3 text-sm text-green-800" role="status">{saved}</p>}
        <Card className="space-y-3">
          <label htmlFor="old-list" className="block font-semibold">The list, one item per line</label>
          <TextArea id="old-list" rows={8} value={text} maxLength={20000} onChange={(e) => { setText(e.target.value); setSaved('') }} placeholder={'Snorkel\n3 x shorts\nUkulele'} />
        </Card>
        <Card className="space-y-3">
          <h2 className="font-semibold">What kind of trip is it for?</h2>
          <Chips label="Kind of trip" options={options(TRIP_TYPE_LABEL)} isOn={(v) => v === type} onTap={setType} />
          <h2 className="pt-1 font-semibold">Whose list is it?</h2>
          <Chips label="Whose list" options={[...people.map((p) => ({ value: p.id, label: p.name })), { value: SHARED, label: 'Shared' }]} isOn={(v) => v === who} onTap={setWho} />
        </Card>
        {text.trim() && !found.length && <Notice>Could not find any items. Write one per line</Notice>}
        {found.length > 0 && (
          <Card className="space-y-2">
            <h2 className="font-semibold">Found {found.length} {found.length === 1 ? 'item' : 'items'}</h2>
            <p className="break-words">{found.map((f) => (f.qty > 1 ? `${f.name} × ${f.qty}` : f.name)).join(', ')}</p>
          </Card>
        )}
        <ErrorBox>{error}</ErrorBox>
        <Button className="w-full" disabled={busy || !type || !found.length} onClick={() => void save()}>{busy ? 'Saving …' : 'Save'}</Button>
        {lists.length > 0 && (
          <Card>
            <h2 className="font-semibold">Lists you have pasted</h2>
            <ul className="divide-y divide-line/70">
              {lists.map((t) => (
                <li key={t.id} className="flex min-h-14 items-center justify-between gap-3">
                  <span className="min-w-0"><span className="block break-words">{t.name}</span><span className="text-sm text-muted">{longDate(t.start_date)} · {t.total} {t.total === 1 ? 'item' : 'items'}</span></span>
                  <button type="button" aria-label={`Delete ${t.name}`} className="min-h-11 shrink-0 px-2 font-semibold text-red-700" onClick={() => void remove(t)}>Delete</button>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </Page>
    </>
  )
}
