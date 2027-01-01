import { useState } from 'react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { errorText } from '../lib/errors'
import { Button, ErrorBox, Field, Input } from './ui'

/** Remembered for 10 minutes: the phone may reload the app while the user reads the code in the mail app */
const SENT_KEY = 'propack:code-sent'
interface Sent { email: string; request: string; sentAt: number }
function sentRecently(): Sent | null {
  try {
    const s = JSON.parse(localStorage.getItem(SENT_KEY) ?? 'null') as Sent | null
    return s?.request && Date.now() - s.sentAt < 10 * 60_000 ? s : null
  } catch {
    return null
  }
}
function rememberSent(sent: Sent | null) {
  try {
    if (sent) localStorage.setItem(SENT_KEY, JSON.stringify(sent))
    else localStorage.removeItem(SENT_KEY)
  } catch {
    // only a convenience
  }
}

/** Login with a code by email, no password */
export function LoginForm({ email: first = '', invite }: { email?: string; invite?: string }) {
  const { accept } = useAuth()
  const [email, setEmail] = useState(() => sentRecently()?.email ?? first)
  /** The request the code belongs to. Empty = not asked yet */
  const [request, setRequest] = useState(() => sentRecently()?.request ?? '')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const address = email.trim().toLowerCase()

  async function send() {
    setError('')
    setBusy(true)
    try {
      const { request, devCode } = await api.loginStart(address, invite)
      rememberSent({ email: address, request, sentAt: Date.now() })
      setCode(devCode ?? '')
      setRequest(request)
    } catch (e) {
      setError(errorText(e))
    }
    setBusy(false)
  }
  async function verify() {
    setError('')
    setBusy(true)
    try {
      const me = await api.loginVerify(address, request, code.replace(/\D/g, ''))
      rememberSent(null)
      accept(me)
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  if (!request)
    return (
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void send() }}>
        <Field label="Email">
          <Input type="email" inputMode="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <ErrorBox>{error}</ErrorBox>
        <Button type="submit" className="w-full" disabled={busy || !email.includes('@')}>
          {busy ? 'Sending …' : 'Send me a login code'}
        </Button>
      </form>
    )
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void verify() }}>
      <p className="text-sm">
        If <strong className="break-all">{address}</strong> can use ProPack, an email is on its way. Type the code from it here
      </p>
      <Field label="Code from the email">
        <Input
          inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} autoFocus
          onChange={(e) => setCode(e.target.value)} className="text-center text-2xl tracking-[0.4em]"
        />
      </Field>
      <ErrorBox>{error}</ErrorBox>
      <Button type="submit" className="w-full" disabled={busy || code.replace(/\D/g, '').length !== 6}>
        {busy ? 'Checking …' : 'Log in'}
      </Button>
      <button
        type="button" className="min-h-11 text-sm text-brand underline"
        onClick={() => { rememberSent(null); setRequest(''); setCode(''); setError('') }}
      >
        Wrong email, or no email? Try again
      </button>
    </form>
  )
}
