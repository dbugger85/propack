import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { Chips } from '../components/Chips'
import { NoInternet } from '../components/Guards'
import { LoginForm } from '../components/LoginForm'
import { Brand, Button, Card, ErrorBox, Field, Input, Loading, Notice, Page, Title } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { errorText } from '../lib/errors'
import type { InvitePreview } from '../lib/types'

const NEW = 'new'

/** The family link. Opening it changes nothing (chat apps open links to check them); only «Join» does */
export default function JoinPage() {
  const { code = '' } = useParams()
  const { status, needsLogin, checking, email, household, accept, refresh } = useAuth()
  const go = useNavigate()
  const [preview, setPreview] = useState<InvitePreview | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [who, setWho] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const loggedIn = status === 'in'

  useEffect(() => {
    if (!loggedIn) return
    let on = true
    api.invitePreview(code).then((p) => { if (on) { setPreview(p); if (!p.candidates.length) setWho(NEW) } }, (e) => { if (on) setError(e) })
    return () => { on = false }
  }, [loggedIn, code])

  if (status === 'loading' || (status === 'known' && checking)) return <Loading />
  if (status === 'known' && !needsLogin) return <NoInternet retry={() => void refresh()} />
  if (preview?.member && household) return <Navigate to="/" replace />

  async function join() {
    setBusy(true)
    setError(null)
    try {
      accept(await api.join(code, who === NEW ? { name: name.trim() } : { personId: who }))
      void go('/', { replace: true })
    } catch (e) {
      setError(e)
      setBusy(false)
      // Someone may have taken that name a moment ago: show who is left
      if (e instanceof ApiError && e.code === 'PERSON_TAKEN') { setWho(''); void api.invitePreview(code).then(setPreview, setError) }
    }
  }
  const top = <div className="pt-6 pb-2"><Brand /></div>
  if (!loggedIn)
    return (
      <Page>
        {top}
        <Title>You are invited</Title>
        <p>Someone wants to pack together with you on ProPack. Log in with your own email to join</p>
        <Card><LoginForm email={email} invite={code} /></Card>
      </Page>
    )
  if (!preview) {
    if (!error) return <Loading />
    return <Page>{top}<Notice>{errorText(error)}</Notice><Link to="/" className="inline-flex min-h-11 items-center text-brand underline">Go to ProPack</Link></Page>
  }
  return (
    <Page>
      {top}
      <Title>Join the family</Title>
      <p>{preview.invitedBy.join(' and ')} {preview.invitedBy.length === 1 ? 'invites' : 'invite'} you to pack together</p>
      <Card className="space-y-4">
        {preview.candidates.length > 0 && (
          <>
            <h2 className="font-semibold">Who are you?</h2>
            <Chips
              big label="Who are you" options={[...preview.candidates.map((c) => ({ value: c.id, label: c.name })), { value: NEW, label: 'Someone else' }]}
              isOn={(v) => v === who} onTap={setWho}
            />
          </>
        )}
        {who === NEW && <Field label="Your name"><Input value={name} maxLength={40} autoComplete="given-name" onChange={(e) => setName(e.target.value)} /></Field>}
      </Card>
      <ErrorBox>{error ? errorText(error) : ''}</ErrorBox>
      <Button className="w-full" disabled={busy || !who || (who === NEW && !name.trim())} onClick={() => void join()}>{busy ? 'Joining …' : 'Join'}</Button>
      <p className="text-sm text-muted">Logged in as {email}</p>
    </Page>
  )
}
