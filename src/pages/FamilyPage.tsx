import { useState } from 'react'
import { useConfirm } from '../components/Confirm'
import { PersonFields } from '../components/PersonFields'
import { Sheet } from '../components/Sheet'
import { Badge, Button, Card, ErrorBox, Page, TopBar } from '../components/ui'
import type { AgeGroup } from '../engine/types'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { errorText } from '../lib/errors'
import { newId } from '../lib/id'
import { AGE_LABEL } from '../lib/labels'

interface Draft { id: string; name: string; age_group: AgeGroup; isNew: boolean; canLogIn: boolean }

export default function FamilyPage() {
  const { people, me, refresh } = useAuth()
  const ask = useConfirm()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try {
      await action()
      await refresh()
      setDraft(null)
    } catch (e) {
      setError(errorText(e))
    }
    setBusy(false)
  }
  const save = (d: Draft) => {
    const v = { name: d.name.trim(), age_group: d.age_group }
    return run(() => (d.isNew ? api.addPerson({ id: d.id, ...v }) : api.updatePerson(d.id, v)))
  }
  async function remove(d: Draft) {
    const name = people.find((p) => p.id === d.id)?.name ?? d.name
    if (await ask(`Remove ${name}? Their items on all trips are deleted too`, { confirm: 'Remove', danger: true })) await run(() => api.deletePerson(d.id))
  }
  return (
    <>
      <TopBar title="Family" back="/" />
      <Page>
        <Card>
          <ul className="divide-y divide-line/70">
            {people.map((p) => (
              <li key={p.id}>
                <button
                  type="button" className="flex min-h-14 w-full items-center justify-between gap-3 text-left"
                  onClick={() => { setError(''); setDraft({ id: p.id, name: p.name, age_group: p.age_group, isNew: false, canLogIn: !!p.email }) }}
                >
                  <span className="min-w-0">
                    <span className="block font-semibold break-words">{p.name}{p.id === me && ' (you)'}</span>
                    <span className="text-sm text-muted">{AGE_LABEL[p.age_group]}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-3">
                    {p.email && <Badge tone="blue">Can log in</Badge>}
                    <span className="text-sm font-semibold text-brand">Change</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
        <Button variant="secondary" className="w-full" onClick={() => { setError(''); setDraft({ id: newId(), name: '', age_group: 'child', isNew: true, canLogIn: false }) }}>
          Add a person
        </Button>
      </Page>
      {draft && (
        <Sheet title={draft.isNew ? 'New person' : 'Change person'} onClose={() => setDraft(null)}>
          <PersonFields name={draft.name} age={draft.age_group} onName={(name) => setDraft({ ...draft, name })} onAge={(age_group) => setDraft({ ...draft, age_group })} />
          <ErrorBox>{error}</ErrorBox>
          <div className="grid gap-2">
            <Button disabled={busy || !draft.name.trim()} onClick={() => void save(draft)}>{busy ? 'Saving …' : 'Save'}</Button>
            {!draft.isNew && !draft.canLogIn && <Button variant="danger" disabled={busy} onClick={() => void remove(draft)}>Remove</Button>}
          </div>
        </Sheet>
      )}
    </>
  )
}
