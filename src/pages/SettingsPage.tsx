import { useState } from 'react'
import { useConfirm } from '../components/Confirm'
import { Button, Card, ErrorBox, Page, TopBar } from '../components/ui'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { errorText } from '../lib/errors'

export default function SettingsPage() {
  const { email, logOut, forget } = useAuth()
  const ask = useConfirm()
  const [error, setError] = useState('')

  async function run(action: () => Promise<unknown>) {
    setError('')
    try {
      await action()
    } catch (e) {
      setError(errorText(e))
    }
  }
  async function deleteAll() {
    const yes = await ask('This deletes the family, every trip and every login for everyone in it. It cannot be undone', {
      title: 'Delete everything', confirm: 'Delete', danger: true, typeToConfirm: 'DELETE',
    })
    if (yes) await run(async () => { await api.deleteHousehold(); forget() })
  }
  return (
    <>
      <TopBar title="Settings" back="/" />
      <Page>
        <ErrorBox>{error}</ErrorBox>
        <Card className="space-y-3">
          <p>Logged in as <strong className="break-all">{email}</strong></p>
          <Button variant="secondary" className="w-full" onClick={() => void run(logOut)}>Log out</Button>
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
