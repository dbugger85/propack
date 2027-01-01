import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Chips } from '../components/Chips'
import { OfflineNote } from '../components/SyncLine'
import { Button, Card, ErrorBox, Field, Input, Page, TopBar } from '../components/ui'
import type { TripType } from '../engine/types'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { errorText } from '../lib/errors'
import { newId } from '../lib/id'
import { kindList, type Kind } from '../lib/kinds'
import { options, TRIP_TYPE_LABEL } from '../lib/labels'

/** The kinds of trips to choose from: the family's own, and the built-in ones */
export default function KindsPage() {
  const go = useNavigate()
  const { household, refresh } = useAuth()
  const back = (useLocation().state as { back?: string } | null)?.back ?? '/settings'
  const [id] = useState(newId)
  const [name, setName] = useState('')
  const [base, setBase] = useState<TripType | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [listError, setListError] = useState('')
  const all = kindList(household)
  const shown = all.filter((k) => !k.hidden && !k.removed)

  async function make() {
    if (!base) return
    setBusy(true)
    setError('')
    try {
      await api.setKind(id, { name: name.trim(), base })
      await refresh()
      void go(`/kinds/${id}`, { state: { back } })
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }
  async function change(k: Kind, set: { hidden?: true | null; removed?: true | null }) {
    setBusy(true)
    setListError('')
    try {
      await api.setKind(k.id, set)
      await refresh()
    } catch (e) {
      setListError(errorText(e))
    }
    setBusy(false)
  }
  const row = (k: Kind) => {
    const [label, set] = k.removed ? (['Put back', { removed: null }] as const) : k.hidden ? (['Show', { hidden: null }] as const) : (['Hide', { hidden: true }] as const)
    return (
      <li key={k.id} className="flex min-h-14 items-center justify-between gap-3">
        <span className="min-w-0 break-words">{k.name}</span>
        <span className="flex shrink-0">
          <button type="button" disabled={busy} aria-label={`${label} ${k.name}`} className="min-h-11 px-2 font-semibold text-brand" onClick={() => void change(k, set)}>{label}</button>
          {!k.removed && <Link to={`/kinds/${k.id}`} state={{ back }} aria-label={`Edit ${k.name}`} className="flex min-h-11 items-center px-2 font-semibold text-brand">Edit</Link>}
        </span>
      </li>
    )
  }
  const group = (title: string, list: Kind[], text?: string) => list.length > 0 && (
    <Card>
      <h2 className="font-semibold">{title}</h2>
      {text && <p className="text-sm text-muted">{text}</p>}
      <ul className="divide-y divide-line/70">{list.map(row)}</ul>
    </Card>
  )
  return (
    <>
      <TopBar title="Kinds of trips" back={back} />
      <Page>
        <OfflineNote />
        <ErrorBox>{listError}</ErrorBox>
        {group('Your own', shown.filter((k) => k.own))}
        <Card className="space-y-3">
          <h2 className="font-semibold">Make your own</h2>
          <Field label="Name"><Input value={name} maxLength={40} placeholder="For example Grandma's cabin" onChange={(e) => setName(e.target.value)} /></Field>
          <p className="font-semibold">Which one is it most like?</p>
          <Chips label="Most like" options={options(TRIP_TYPE_LABEL)} isOn={(v) => v === base} onTap={setBase} />
          <p className="text-sm text-muted">It starts with that list. Then you choose what to add and leave out</p>
          <ErrorBox>{error}</ErrorBox>
          <Button className="w-full" disabled={busy || !name.trim() || !base} onClick={() => void make()}>{busy ? 'Saving …' : 'Make it'}</Button>
        </Card>
        {group('Built in', shown.filter((k) => !k.own))}
        {group('Hidden', all.filter((k) => k.hidden && !k.removed), 'You find these under «Other» when you make a trip')}
        {group('Removed', all.filter((k) => k.removed))}
      </Page>
    </>
  )
}
