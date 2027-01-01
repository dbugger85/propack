import { useState } from 'react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { errorText } from '../lib/errors'
import { longDate, today } from '../lib/format'
import { copyText, shareText } from '../lib/share'
import { useConfirm } from './Confirm'
import { Button, Card, ErrorBox } from './ui'

/** The family link: how a partner gets in */
export function InviteCard() {
  const { household, refresh } = useAuth()
  const ask = useConfirm()
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const invite = household?.invite
  const url = invite ? `${location.origin}/join/${invite.code}` : ''

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try {
      await action()
      await refresh()
    } catch (e) {
      setError(errorText(e))
    }
    setBusy(false)
  }
  async function copy() {
    if (await copyText(url)) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } else setError('Could not copy. Hold your finger on the link to copy it')
  }
  async function renew() {
    if (await ask('Make a new link? The old link stops working. Those who already joined stay', { confirm: 'New link' })) await run(api.invite)
  }
  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-bold">Invite your partner</h2>
      <p className="text-sm text-muted">They see all your trips and can pack, change and invite, just like you. Send the link only to your own family, never to friends</p>
      {invite ? (
        <>
          <p className="glass-field rounded-2xl p-3 text-sm break-all select-all">{url}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button onClick={() => void shareText('Join our family on ProPack, so we can pack together', url).then((ok) => { if (!ok) void copy() })}>Share</Button>
            <Button variant="secondary" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy'}</Button>
          </div>
          <p className="text-sm text-muted">Works until {longDate(today(new Date(invite.expiresAt)))}</p>
          <div className="flex gap-5 text-sm">
            <button type="button" disabled={busy} className="min-h-11 text-brand underline" onClick={() => void renew()}>Make a new link</button>
            <button type="button" disabled={busy} className="min-h-11 text-red-700 underline" onClick={() => void run(api.stopInvite)}>Stop the link</button>
          </div>
        </>
      ) : (
        <Button className="w-full" disabled={busy} onClick={() => void run(api.invite)}>Make a family link</Button>
      )}
      <ErrorBox>{error}</ErrorBox>
    </Card>
  )
}
