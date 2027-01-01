import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api'
import { errorText } from '../lib/errors'
import { longDate, today } from '../lib/format'
import { copyText, shareText } from '../lib/share'
import { useConfirm } from './Confirm'
import { Button, Card, ErrorBox } from './ui'

/** A link for a friend to start a family of their own. Shown only when made: the server keeps just a hash */
export function FriendCard() {
  const ask = useConfirm()
  const [link, setLink] = useState<{ code: string; expiresAt: string } | null>(null)
  const [unused, setUnused] = useState(0)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const url = link ? `${location.origin}/friend/${link.code}` : ''

  const count = useCallback(() => api.friendLinks().then((r) => setUnused(r.unused), () => {}), [])
  useEffect(() => void count(), [count])
  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try {
      await action()
      await count()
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
  async function stop() {
    if (await ask('Stop all friend links that are not used yet? Friends who have started keep their families', { confirm: 'Stop links', danger: true }))
      await run(async () => { await api.stopFriendLinks(); setLink(null) })
  }
  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">Invite a friend</h2>
      <p className="text-sm text-muted">Your friend starts their own family with their own trips. You do not see each other's lists. Each link works for one friend</p>
      {link && (
        <>
          <p className="glass-field rounded-2xl p-3 text-sm break-all select-all">{url}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button onClick={() => void shareText('Try ProPack, a packing list for the whole family', url).then((ok) => { if (!ok) void copy() })}>Share</Button>
            <Button variant="secondary" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy'}</Button>
          </div>
          <p className="text-sm text-muted">Works once, until {longDate(today(new Date(link.expiresAt)))}. Send it now: it is not shown again</p>
        </>
      )}
      <Button variant="secondary" className="w-full" disabled={busy} onClick={() => void run(async () => setLink(await api.makeFriendLink()))}>
        {link ? 'Make a link for another friend' : 'Make a friend link'}
      </Button>
      {unused > 0 && (
        <p className="flex items-center justify-between gap-3 text-sm text-muted">
          <span>{unused} {unused === 1 ? 'link' : 'links'} not used yet</span>
          <button type="button" disabled={busy} className="min-h-11 text-red-700 underline" onClick={() => void stop()}>Stop {unused === 1 ? 'it' : 'them'}</button>
        </p>
      )}
      <ErrorBox>{error}</ErrorBox>
    </Card>
  )
}
