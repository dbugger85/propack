import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { AddItem } from '../components/AddItem'
import { Chips } from '../components/Chips'
import { useConfirm } from '../components/Confirm'
import { OfflineNote } from '../components/SyncLine'
import { Button, Card, ErrorBox, Input, Notice, Page, TopBar } from '../components/ui'
import { reasonText } from '../engine/reasons'
import { CATEGORIES, type Category } from '../engine/types'
import { api, type KindChange } from '../lib/api'
import { useAuth } from '../lib/auth'
import { errorText } from '../lib/errors'
import { EACH, findKind, grouped, itemChange, kindItems } from '../lib/kinds'
import { CATEGORY_LABEL, TRIP_TYPE_LABEL } from '../lib/labels'
import { suggestFor } from '../lib/learning'
import { fromTyped } from '../lib/makeItems'
import type { HistoryTrip, Household } from '../lib/types'
import { autoClimate } from '../lib/weather'

const SHARED = 'shared'

/** One kind of trip: its name, and what to bring. Shows the list as the app would make it now, learning included */
export default function KindPage() {
  const { id = '' } = useParams()
  const go = useNavigate()
  const ask = useConfirm()
  const { household, people, refresh } = useAuth()
  const state = useLocation().state as { back?: string } | null
  const kind = findKind(household, id)
  const [name, setName] = useState(kind?.name ?? '')
  const [to, setTo] = useState(people.length > 1 ? EACH : (people[0]?.id ?? SHARED))
  const [past, setPast] = useState<HistoryTrip[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')

  const load = useCallback(() => api.history().then((r) => setPast(r.trips), (e) => { setPast([]); setError(errorText(e)) }), [])
  useEffect(() => void load(), [load])

  const base = kind?.base
  // A plain trip of 3 nights. Flying, warm weather and so on add their own things on a real trip
  const list = useCallback((h: Household) => (!base ? [] : suggestFor({
    type: base, kind: id, nights: 3, climate: autoClimate(base, null), flying: false, driving: false, swimming: false, laundry: false, abroad: false,
    people: people.map((p) => ({ id: p.id, ageGroup: p.age_group })),
  }, past ?? [], h).filter((s) => s.place === 'list')), [base, id, people, past])
  const groups = useMemo(() => grouped(household ? list(household) : []), [list, household])

  const back = '/kinds'
  if (!kind || !household) return <><TopBar title="Kind of trip" back={back} /><Page><Notice>This kind of trip does not exist any more</Notice></Page></>

  const left = kindItems(household, id).filter((i) => i.pref === 'never' && (!i.who || i.who === EACH || people.some((p) => p.id === i.who)))
  const nameOf = (who: string | null) => (who === null ? 'Shared' : who === EACH ? 'Each person' : (people.find((p) => p.id === who)?.name ?? ''))

  async function save(set: KindChange | null) {
    setBusy(true)
    setError('')
    setNote('')
    try {
      await api.setKind(id, set)
      await refresh()
      return true
    } catch (e) {
      setError(errorText(e))
      return false
    } finally {
      setBusy(false)
    }
  }
  async function add(text: string) {
    const row = fromTyped(text, null)
    const who = to === SHARED ? null : to
    const has = groups.find((g) => g.key === row.item_key && g.shared === (who === null))
    if (has && (who === null || (who === EACH ? has.who.length === people.length : has.who.includes(who)))) return setNote(`${row.name} is already on the list`)
    await save({ items: itemChange(household, id, row.item_key, who, { pref: 'always', name: row.name, category: row.category, ...(row.qty > 1 ? { qty: row.qty } : {}) }) })
  }
  /** Back to the app's own suggestion if it has one, else as the family's own */
  function putBack(key: string, who: string | null, item: { name: string; category: Category }) {
    const change = (value: { pref: 'always'; name: string; category: Category } | null) => itemChange(household, id, key, who, value)
    const without = { ...household!, kinds: { ...household!.kinds, [id]: { ...household!.kinds?.[id], items: {} } } }
    const byItself = list(without).some((s) => s.key === key && (who === null ? s.personId === null : who === EACH ? s.personId !== null : s.personId === who))
    return save({ items: change(byItself ? null : { pref: 'always', name: item.name, category: item.category }) })
  }
  async function remove() {
    if (!(await ask(`Delete ${kind!.name}? Trips you have made with it stay`, { confirm: 'Delete', danger: true }))) return
    if (await save(null)) void go(back, { replace: true, state })
  }
  async function reset() {
    if (await ask('Take away all your changes to this kind of trip? What the app has learned from your trips stays', { confirm: 'Start over' }))
      if (await save(null)) setName(TRIP_TYPE_LABEL[kind!.base])
  }
  const changed = !kind.own && Object.keys(household.kinds?.[id] ?? {}).length > 0
  return (
    <>
      <TopBar title={kind.name} back={back} backState={state} />
      <Page>
        <OfflineNote />
        <Card>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (name.trim() && name.trim() !== kind.name) void save({ name: name.trim() }) }}>
            <label htmlFor="kind-name" className="block font-semibold">Name</label>
            <Input id="kind-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
            {name.trim() && name.trim() !== kind.name && <Button type="submit" className="w-full" disabled={busy}>Save the name</Button>}
            {kind.own && <p className="text-sm text-muted">Started from {TRIP_TYPE_LABEL[kind.base]}</p>}
          </form>
        </Card>
        <Card className="space-y-3">
          <h2 className="font-semibold">Add something to bring</h2>
          <Chips
            label="Who is it for" isOn={(v) => v === to} onTap={setTo}
            options={[...(people.length > 1 ? [{ value: EACH, label: 'Each person' }] : []), ...people.map((p) => ({ value: p.id, label: p.name })), { value: SHARED, label: 'Shared' }]}
          />
          <AddItem label="Add something to bring" onAdd={(t) => void add(t)} />
          {note && <p role="status" className="text-sm text-muted">{note}</p>}
        </Card>
        <ErrorBox>{error}</ErrorBox>
        <p className="text-sm text-muted">This is the list for 3 nights. Weather, flying and longer trips change it. The app also learns from each trip you finish, but what you choose here always wins</p>
        {past && (
          <Card className="space-y-4">
            <h2 className="text-2xl font-bold tracking-tight">What to bring ({groups.length})</h2>
            {CATEGORIES.filter((c) => groups.some((g) => g.first.category === c)).map((c) => (
              <div key={c}>
                <h3 className="text-sm font-semibold text-muted">{CATEGORY_LABEL[c]}</h3>
                <ul className="divide-y divide-line/70">
                  {groups.filter((g) => g.first.category === c).map((g) => {
                    const why = reasonText(g.first.reason, kind.base, kind.named ? kind.name : undefined)
                    return (
                      <li key={`${g.key}|${g.shared}`} className="flex min-h-14 items-center justify-between gap-3 py-1.5">
                        <span className="min-w-0 break-words">
                          {g.name}{g.first.qty > 1 && ` × ${g.first.qty}`}
                          <span className="block text-sm text-muted">{g.shared ? 'Shared' : g.who.length > 1 && g.who.length === people.length ? 'Each person' : g.who.map(nameOf).join(', ')}{why && ` · ${why}`}</span>
                        </span>
                        <button
                          type="button" disabled={busy} aria-label={`Remove ${g.name}`} className="min-h-11 shrink-0 px-2 font-semibold text-brand"
                          onClick={() => void save({ items: itemChange(household, id, g.key, g.shared ? null : EACH, { pref: 'never', name: g.name, category: g.first.category }) })}
                        >
                          Remove
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </Card>
        )}
        {left.length > 0 && (
          <Card>
            <h2 className="text-xl font-bold tracking-tight">Removed ({left.length})</h2>
            <ul className="divide-y divide-line/70">
              {left.map((i) => (
                <li key={`${i.key}|${i.who}`} className="flex min-h-14 items-center justify-between gap-3 py-1.5">
                  <span className="min-w-0 break-words">{i.name}<span className="block text-sm text-muted">{nameOf(i.who)}</span></span>
                  <button type="button" disabled={busy} aria-label={`Put back ${i.name}`} className="min-h-11 shrink-0 px-2 font-semibold text-brand" onClick={() => void putBack(i.key, i.who, i)}>Put back</button>
                </li>
              ))}
            </ul>
          </Card>
        )}
        <div className="space-y-3">
          {!kind.removed && (
            <Button variant="secondary" className="w-full" disabled={busy} onClick={() => void save({ hidden: kind.hidden ? null : true })}>
              {kind.hidden ? 'Show this kind of trip' : 'Hide under «Other»'}
            </Button>
          )}
          {!kind.own && (
            <Button variant={kind.removed ? 'secondary' : 'danger'} className="w-full" disabled={busy} onClick={() => void save({ removed: kind.removed ? null : true })}>
              {kind.removed ? 'Put back this kind of trip' : 'Remove this kind of trip'}
            </Button>
          )}
          {changed && <Button variant="secondary" className="w-full" disabled={busy} onClick={() => void reset()}>Take away my changes</Button>}
          {kind.own && <Button variant="danger" className="w-full" disabled={busy} onClick={() => void remove()}>Delete this kind of trip</Button>}
        </div>
      </Page>
    </>
  )
}
