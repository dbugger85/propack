import { useState } from 'react'
import { Navigate } from 'react-router'
import { PersonFields } from '../components/PersonFields'
import { RequireLogin } from '../components/Guards'
import { Button, Card, ErrorBox, Field, Input, Page, Title } from '../components/ui'
import type { AgeGroup } from '../engine/types'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { errorText } from '../lib/errors'
import { newId } from '../lib/id'

interface Draft { id: string; name: string; age_group: AgeGroup }

export default function WelcomePage() {
  return <RequireLogin><Welcome /></RequireLogin>
}
/** invite: the code of a friend link, which gives the right to start a family */
export function Welcome({ invite }: { invite?: string }) {
  const { household, accept } = useAuth()
  const [myId] = useState(newId)
  const [myName, setMyName] = useState('')
  const [others, setOthers] = useState<Draft[]>([])
  const [made, setMade] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (household && !busy) return <Navigate to="/" replace />

  const change = (id: string, set: Partial<Draft>) => setOthers((o) => o.map((p) => (p.id === id ? { ...p, ...set } : p)))
  async function save() {
    setBusy(true)
    setError('')
    try {
      // Trying again after a lost connection: the family may be there already, and adding a person twice is harmless
      if (!made) await api.createHousehold({ name: 'Our family', myName: myName.trim(), personId: myId, invite })
      setMade(true)
      for (const p of others) if (p.name.trim()) await api.addPerson({ ...p, name: p.name.trim() })
      const me = await api.me()
      setBusy(false)
      accept(me)
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }
  return (
    <Page>
      <Title className="pt-4">Who do you pack for?</Title>
      <p>Children without a phone are just names on the list. You can change this later</p>
      <Card>
        <Field label="Your name">
          <Input value={myName} maxLength={40} autoComplete="given-name" autoFocus onChange={(e) => setMyName(e.target.value)} />
        </Field>
      </Card>
      {others.map((p) => (
        <Card key={p.id} className="space-y-2">
          <PersonFields name={p.name} age={p.age_group} onName={(name) => change(p.id, { name })} onAge={(age_group) => change(p.id, { age_group })} />
          <button type="button" className="min-h-11 text-sm text-red-700 underline" onClick={() => setOthers((o) => o.filter((x) => x.id !== p.id))}>
            Remove
          </button>
        </Card>
      ))}
      <Button variant="secondary" className="w-full" onClick={() => setOthers((o) => [...o, { id: newId(), name: '', age_group: o.length ? 'child' : 'adult' }])}>
        Add a person
      </Button>
      <ErrorBox>{error}</ErrorBox>
      <Button className="w-full" disabled={busy || !myName.trim()} onClick={() => void save()}>{busy ? 'Saving …' : 'Done'}</Button>
    </Page>
  )
}
