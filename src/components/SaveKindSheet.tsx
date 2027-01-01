import { useState } from 'react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { errorText } from '../lib/errors'
import { newId } from '../lib/id'
import { itemsFromTrip, type Kind } from '../lib/kinds'
import type { ItemRow } from '../lib/types'
import { Sheet } from './Sheet'
import { Button, ErrorBox, Field, Input } from './ui'

/** Makes a kind of trip from how a trip's list has become */
export function SaveKindSheet({ from, items, coming, onClose, onSaved }: {
  from: Kind
  items: ItemRow[]
  coming: string[]
  onClose: () => void
  onSaved: (name: string) => void
}) {
  const { household, people, refresh } = useAuth()
  // Trying again after a lost connection makes the same kind, not a second one
  const [id] = useState(newId)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save() {
    setBusy(true)
    setError('')
    // Answers for someone who has left the family mean nothing any more
    const known = (who: string) => !who || who === '*' || people.some((p) => p.id === who)
    const list = Object.entries(itemsFromTrip(household, from, items, coming)).filter(([k]) => known(k.slice(k.lastIndexOf('|') + 1)))
    try {
      await api.setKind(id, { name: name.trim(), base: from.base, items: Object.fromEntries(list) })
      await refresh()
      onSaved(name.trim())
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }
  return (
    <Sheet title="Save as a kind of trip" onClose={onClose}>
      <p className="text-sm text-muted">You can then choose it for new trips. It remembers what you added to this list and what you took off</p>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (name.trim() && !busy) void save() }}>
        <Field label="Name"><Input value={name} maxLength={40} placeholder="For example Grandma's cabin" onChange={(e) => setName(e.target.value)} /></Field>
        <ErrorBox>{error}</ErrorBox>
        <Button type="submit" className="w-full" disabled={busy || !name.trim()}>{busy ? 'Saving …' : 'Save'}</Button>
      </form>
    </Sheet>
  )
}
