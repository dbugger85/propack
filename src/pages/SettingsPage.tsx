import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useConfirm } from '../components/Confirm'
import { FriendCard } from '../components/FriendCard'
import { InstallCard } from '../components/InstallCard'
import { OfflineNote } from '../components/SyncLine'
import { Button, Card, ErrorBox, Page, TopBar } from '../components/ui'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { errorText } from '../lib/errors'
import { toPrefs } from '../lib/learning'
import { useSyncState } from '../sync/SyncProvider'

export default function SettingsPage() {
  const go = useNavigate()
  const { email, logOut, forget, household, people, mayInviteFriends, refresh } = useAuth()
  const ask = useConfirm()
  const [error, setError] = useState('')
  const unsent = useSyncState().queue.length

  async function run(action: () => Promise<unknown>) {
    setError('')
    try {
      await action()
    } catch (e) {
      setError(errorText(e))
    }
  }
  // Choices for someone who has left the family mean nothing any more
  const prefs = toPrefs(household?.prefs ?? {}).filter((p) => p.personId === null || people.some((x) => x.id === p.personId))
  const nameOf = (id: string | null) => people.find((p) => p.id === id)?.name ?? 'Shared'
  async function deleteAll() {
    const yes = await ask('This deletes the family, every trip and every login for everyone in it. It cannot be undone', {
      title: 'Delete everything', confirm: 'Delete', danger: true, typeToConfirm: 'DELETE',
    })
    if (yes) await run(async () => { await api.deleteHousehold(); forget() })
  }
  async function leave() {
    const what = unsent === 1 ? '1 change is not sent yet. Log out anyway? It will be lost' : `${unsent} changes are not sent yet. Log out anyway? They will be lost`
    if (!unsent || (await ask(what, { confirm: 'Log out', danger: true }))) await logOut()
  }
  return (
    <>
      <TopBar title="Settings" back="/" />
      <Page>
        <OfflineNote />
        <ErrorBox>{error}</ErrorBox>
        <InstallCard />
        <Card className="space-y-3">
          <h2 className="font-semibold">Kinds of trips</h2>
          <p className="text-sm text-muted">Make your own, and choose what to bring on each</p>
          <Button variant="secondary" className="w-full" onClick={() => void go('/kinds', { state: { back: '/settings' } })}>Make or edit</Button>
        </Card>
        <Card className="space-y-3">
          <h2 className="font-semibold">Paste an old list</h2>
          <p className="text-sm text-muted">The app learns what you bring from packing lists you already have</p>
          <Button variant="secondary" className="w-full" onClick={() => void go('/import')}>Paste a list</Button>
        </Card>
        {prefs.length > 0 && (
          <Card>
            <h2 className="font-semibold">Always and never</h2>
            <ul className="divide-y divide-line/70">
              {prefs.map((p) => (
                <li key={`${p.key}|${p.personId}`} className="flex min-h-14 items-center justify-between gap-3">
                  <span className="min-w-0"><span className="block break-words">{p.name}</span><span className="text-sm text-muted">{p.pref === 'always' ? 'Always bring' : 'Never suggest'} · {nameOf(p.personId)}</span></span>
                  <button
                    type="button" aria-label={`Forget ${p.name}`} className="min-h-11 shrink-0 px-2 font-semibold text-brand"
                    onClick={() => void run(async () => { await api.setPref({ ...p, pref: null }); await refresh() })}
                  >
                    Forget
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {mayInviteFriends && <FriendCard />}
        <Card className="space-y-3">
          <p>Logged in as <strong className="break-all">{email}</strong></p>
          <Button variant="secondary" className="w-full" onClick={() => void leave()}>Log out</Button>
        </Card>
        <Card className="space-y-3">
          <h2 className="font-semibold">Delete everything</h2>
          <p className="text-sm text-muted">Removes the family, all trips and all logins for good</p>
          <Button variant="danger" className="w-full" onClick={() => void deleteAll()}>Delete everything</Button>
        </Card>
      </Page>
    </>
  )
}
