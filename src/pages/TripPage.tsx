import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { AddItem } from '../components/AddItem'
import { CheckRow, PackedProgress } from '../components/CheckRow'
import { Chips } from '../components/Chips'
import { useConfirm } from '../components/Confirm'
import { SaveKindSheet } from '../components/SaveKindSheet'
import { NoInternet } from '../components/Guards'
import { ItemSheet } from '../components/ItemSheet'
import { PackerChips } from '../components/PackerChips'
import { Sheet } from '../components/Sheet'
import { ForecastLine, useForecast } from '../components/Weather'
import { SyncLine } from '../components/SyncLine'
import { Button, Card, ErrorBox, Loading, Notice, Page, TopBar } from '../components/ui'
import { normalise } from '../engine/keys'
import { pairKey } from '../engine/learn'
import { parseReason, reasonText } from '../engine/reasons'
import { CATEGORIES } from '../engine/types'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { errorText } from '../lib/errors'
import { dateRange, today } from '../lib/format'
import { kindOf } from '../lib/kinds'
import { CATEGORY_LABEL } from '../lib/labels'
import { fromTyped } from '../lib/makeItems'
import type { ItemRow } from '../lib/types'
import { useTrip } from '../sync/useTrip'

const SHARED = 'shared'
const MINE = 'mine'
type Toast = { text: string; undo?: () => void }

export default function TripPage() {
  const { id = '' } = useParams()
  return <TripView key={id} id={id} />
}
function TripView({ id }: { id: string }) {
  const go = useNavigate()
  const ask = useConfirm()
  const { people, me, household, refresh } = useAuth()
  const { trip, items, loadError, addItems, patchItem, patchMany, reload, listChanged } = useTrip(id)
  const [filter, setFilter] = useState('all')
  const [openId, setOpenId] = useState('')
  const [menu, setMenu] = useState(false)
  const [saveKind, setSaveKind] = useState(false)
  /** The section whose «Who packs?» is open */
  const [packFor, setPackFor] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [toast, setToast] = useState<Toast | null>(null)
  const f = useForecast(trip?.settings.place, trip?.start_date ?? '', trip?.end_date ?? '')
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 6000)
    return () => clearTimeout(t)
  }, [toast])

  // The people coming, and anyone else who has items here
  const sections = useMemo(() => {
    const has = new Set(items.filter((i) => i.state === 'list').map((i) => i.person_id))
    return [
      ...people.filter((p) => trip?.people.includes(p.id) || has.has(p.id)).map((p) => ({ id: p.id as string | null, name: p.name })),
      { id: null, name: 'Shared' },
    ]
  }, [items, people, trip])

  if (!trip) {
    if (loadError === 'gone')
      return (
        <>
          <TopBar title="Trip" back="/" />
          <Page><Notice>This trip is no longer available</Notice><Link to="/" className="text-brand underline">Go to your trips</Link></Page>
        </>
      )
    if (loadError) return <><TopBar title="Trip" back="/" /><NoInternet retry={() => void reload()}>Open this trip once with internet, then it works offline too</NoInternet></>
    return <Loading title="" back="/" />
  }

  // Things added in the review after the trip were never on the list
  const on = items.filter((i) => i.state === 'list' && i.origin !== 'review')
  // Mine = what I pack: given to me, or for me and not given to anyone
  const isMine = (i: ItemRow) => i.packer_id === me || (i.person_id === me && !i.packer_id)
  const shown = sections.filter((s) => filter === 'all' || filter === (s.id ?? SHARED) || (filter === MINE && on.some((i) => i.person_id === s.id && isMine(i))))
  const visible = (i: ItemRow) => filter === 'all' || filter === (i.person_id ?? SHARED) || (filter === MINE && i.person_id === me)
  const counted = filter === MINE ? on.filter(isMine) : on
  const onTrip = people.filter((p) => sections.some((s) => s.id === p.id))
  const packed = sections.find((s) => (s.id ?? SHARED) === packFor)
  // The name of who packs, unless it is the person it is for
  const packerName = (i: ItemRow) => (i.packer_id && i.packer_id !== i.person_id ? people.find((p) => p.id === i.packer_id)?.name : undefined)
  const kind = kindOf(household, trip)
  const why = (i: ItemRow) => reasonText(parseReason(i.reason), trip.trip_type, kind.named ? kind.name : undefined)
  const before = items.filter((i) => i.state === 'maybe' && i.suggested === 'before' && visible(i))
  const maybe = items.filter((i) => i.state === 'maybe' && i.suggested !== 'before' && i.origin !== 'review' && visible(i))
  const removed = items.filter((i) => i.state === 'removed' && visible(i))
  // Offered when rain is coming. Jackets someone has removed stay removed
  const rain = f?.rainDays ? items.filter((i) => i.state === 'maybe' && i.item_key === 'rain-jacket') : []
  const open = items.find((i) => i.id === openId)
  const nameOf = (i: ItemRow) => people.find((p) => p.id === i.person_id)?.name ?? 'Shared'

  function add(text: string, personId: string | null) {
    const row = fromTyped(text, personId)
    const same = items.filter((i) => i.person_id === personId)
    if (same.some((i) => i.state === 'list' && normalise(i.name) === normalise(row.name)))
      return setToast({ text: `${row.name} is already on the list` })
    // Waiting under «Maybe» or «Removed»? Then bring that one back instead of making a second
    const old = same.find((i) => i.state !== 'list' && i.item_key === row.item_key)
    if (old) patchItem(old.id, { state: 'list', name: row.name })
    else addItems([row])
  }
  async function setPref(i: ItemRow, pref: 'always' | 'never' | null) {
    setError('')
    try {
      await api.setPref({ key: i.item_key, personId: i.person_id, pref, name: i.name, category: i.category })
      await refresh()
    } catch (e) {
      setOpenId('') // the message is on the page behind
      setError(errorText(e))
    }
  }
  function remove(i: ItemRow) {
    setOpenId('')
    patchItem(i.id, { state: 'removed' })
    setToast({ text: `${i.name} removed`, undo: () => patchItem(i.id, { state: 'list' }) })
  }
  async function deleteTrip() {
    setMenu(false)
    if (!(await ask(`Delete ${trip!.name} and its list?`, { confirm: 'Delete', danger: true }))) return
    try {
      await api.deleteTrip(id)
      listChanged()
      void go('/', { replace: true })
    } catch (e) {
      setError(errorText(e))
    }
  }

  return (
    <>
      <TopBar
        title={trip.name} back="/"
        right={<button type="button" aria-label="More" onClick={() => setMenu(true)} className="h-11 w-11 rounded-full text-2xl text-brand">⋯</button>}
      />
      <Page>
        <div className="space-y-2">
          <p className="text-sm text-muted">{dateRange(trip.start_date, trip.end_date)}{trip.settings.destination && ` · ${trip.settings.destination}`}</p>
          <PackedProgress done={counted.filter((i) => i.packed).length} total={counted.length} />
          <SyncLine />
        </div>
        {f && (
          <ForecastLine f={f}>
            {rain.length > 0 && (
              <Button
                variant="secondary" className="w-full"
                onClick={() => { patchMany(rain.map((i) => i.id), { state: 'list' }); setToast({ text: 'Rain jackets are on the list', undo: () => patchMany(rain.map((i) => i.id), { state: 'maybe' }) }) }}
              >
                Add rain jackets
              </Button>
            )}
          </ForecastLine>
        )}
        <ErrorBox>{error}</ErrorBox>
        <Chips
          label="Show" options={[{ value: 'all', label: 'Everyone' }, ...(onTrip.length > 1 ? [{ value: MINE, label: 'Mine' }] : []), ...sections.map((s) => ({ value: s.id ?? SHARED, label: s.name }))]}
          isOn={(v) => v === filter} onTap={setFilter}
        />
        <Fold title="You brought this before" startOpen rows={before} button="Add" why={why} nameOf={filter === 'all' ? nameOf : undefined} onTap={(i) => patchItem(i.id, { state: 'list' })} />
        {shown.map((s) => {
          const mine = on.filter((i) => i.person_id === s.id && (filter !== MINE || isMine(i)))
          return (
            <Card key={s.id ?? SHARED} className="space-y-3">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-2xl font-bold tracking-tight break-words">{s.name}</h2>
                <span className="shrink-0 text-sm text-muted tabular-nums">{mine.filter((i) => i.packed).length} of {mine.length}</span>
              </div>
              {onTrip.length > 1 && filter !== MINE && mine.some((i) => !i.packed) && (
                <button type="button" className="-my-2 min-h-11 text-sm font-semibold text-brand" onClick={() => setPackFor(s.id ?? SHARED)}>
                  Who packs {s.id ? 'for ' + s.name : 'the shared things'}?
                </button>
              )}
              {CATEGORIES.filter((c) => mine.some((i) => i.category === c)).map((c) => (
                <div key={c}>
                  <h3 className="text-sm font-semibold text-muted">{CATEGORY_LABEL[c]}</h3>
                  {mine.filter((i) => i.category === c).map((i) => (
                    <CheckRow
                      key={i.id} checked={!!i.packed} onToggle={() => patchItem(i.id, { packed: i.packed ? 0 : 1 })}
                      menu={<button type="button" aria-label={`Change ${i.name}`} onClick={() => setOpenId(i.id)} className="-mr-2 h-12 w-11 shrink-0 text-xl text-muted">⋯</button>}
                    >
                      {i.name}{i.qty > 1 && <span className="font-semibold tabular-nums"> × {i.qty}</span>}
                      {packerName(i) && <span className="ml-2 inline-block max-w-32 truncate rounded-full bg-brand-soft px-2 py-0.5 align-middle text-xs font-semibold text-brand">{packerName(i)}</span>}
                    </CheckRow>
                  ))}
                </div>
              ))}
              {(filter !== MINE || s.id === me) && <AddItem label={`Add item for ${s.name}`} onAdd={(t) => add(t, s.id)} />}
            </Card>
          )
        })}
        {filter === MINE && !counted.length && <p className="py-4 text-center text-muted">Nothing is yours to pack yet. Tap ⋯ on an item to take it</p>}
        <Fold title="Maybe" rows={maybe} button="Add" nameOf={filter === 'all' ? nameOf : undefined} onTap={(i) => patchItem(i.id, { state: 'list' })} />
        <Fold title="Removed" rows={removed} button="Put back" nameOf={filter === 'all' ? nameOf : undefined} onTap={(i) => patchItem(i.id, { state: 'list' })} />
      </Page>

      {open && (
        <ItemSheet
          key={open.id} item={open} reason={why(open)}
          pref={household?.prefs[pairKey(open.item_key, open.person_id)]?.pref} onPref={(p) => setPref(open, p)}
          people={onTrip} onClose={() => setOpenId('')}
          onChange={(set) => patchItem(open.id, set)} onRemove={() => remove(open)}
        />
      )}
      {packed && (
        <Sheet title={packed.id ? `Who packs for ${packed.name}?` : 'Who packs the shared things?'} onClose={() => setPackFor(null)}>
          <p className="text-sm text-muted">This goes for everything not packed yet. You can change single items with ⋯</p>
          <PackerChips
            people={onTrip} value={undefined}
            onPick={(packer_id) => {
              patchMany(on.filter((i) => i.person_id === packed.id && !i.packed && i.packer_id !== packer_id).map((i) => i.id), { packer_id })
              setPackFor(null)
            }}
          />
        </Sheet>
      )}
      {menu && (
        <Sheet title={trip.name} onClose={() => setMenu(false)}>
          <div className="grid gap-2">
            <Button variant="secondary" onClick={() => void go(`/trip/${id}/edit`)}>Edit trip</Button>
            {trip.start_date <= today() && <Button variant="secondary" onClick={() => void go(`/trip/${id}/review`)}>After the trip</Button>}
            <Button variant="secondary" onClick={() => { setMenu(false); setSaveKind(true) }}>Save as a kind of trip</Button>
            <Button variant="danger" onClick={() => void deleteTrip()}>Delete trip</Button>
          </div>
        </Sheet>
      )}
      {saveKind && (
        <SaveKindSheet
          from={kind} items={items} coming={onTrip.map((p) => p.id)} onClose={() => setSaveKind(false)}
          onSaved={(name) => { setSaveKind(false); setToast({ text: `${name} is now a kind of trip` }) }}
        />
      )}
      {toast && (
        <div role="status" className="fixed inset-x-0 bottom-0 z-30 flex justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="flex min-h-12 max-w-full items-center gap-3 glass-float rounded-full px-5 text-ink">
            <span className="truncate">{toast.text}</span>
            {toast.undo && (
              <button type="button" className="min-h-12 px-2 font-bold text-brand" onClick={() => { toast.undo!(); setToast(null) }}>Undo</button>
            )}
          </div>
        </div>
      )}
    </>
  )
}

/** A folded list with one button per row: «Maybe» and «Removed» */
function Fold({ title, rows, button, startOpen = false, why, nameOf, onTap }: {
  title: string
  rows: ItemRow[]
  button: string
  startOpen?: boolean
  /** A small line under each row */
  why?: (i: ItemRow) => string
  /** Shows who it is for, when several people's items are mixed */
  nameOf?: (i: ItemRow) => string
  onTap: (i: ItemRow) => void
}) {
  const [open, setOpen] = useState(startOpen)
  if (!rows.length) return null
  const groups = nameOf ? [...new Set(rows.map(nameOf))] : [null]
  return (
    <Card>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex min-h-11 w-full items-center justify-between text-left">
        <h2 className="text-xl font-bold tracking-tight">{title} ({rows.length})</h2>
        <span className="text-sm font-semibold text-brand">{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && groups.map((g) => (
        <div key={g ?? ''} className="pt-3">
          {g && <h3 className="font-semibold">{g}</h3>}
          <ul className="divide-y divide-line/70">
            {rows.filter((i) => !nameOf || nameOf(i) === g).map((i) => (
              <li key={i.id} className="flex min-h-12 items-center justify-between gap-3">
                <span className="min-w-0 break-words">{i.name}{i.qty > 1 && ` × ${i.qty}`}{why && <span className="block text-sm text-muted">{why(i)}</span>}</span>
                <button type="button" aria-label={`${button} ${i.name}`} onClick={() => onTap(i)} className="min-h-11 shrink-0 px-3 font-semibold text-brand">{button}</button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Card>
  )
}
