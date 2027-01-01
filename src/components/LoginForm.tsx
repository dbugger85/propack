import { useState } from 'react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { errorText } from '../lib/errors'
import { Button, ErrorBox, Field, Input } from './ui'

/** Remembered for 10 minutes: the phone may reload the app while the user reads the code in the mail app */
const SENT_KEY = 'propack:code-sent'
function sentRecently(): string {
  try {
    const s = JSON.parse(localStorage.getItem(SENT_KEY) ?? 'null') as { email: string; sentAt: number } | null
    return s && Date.now() - s.sentAt < 10 * 60_000 ? s.email : ''
  } catch {
    return ''
  }
}
function rememberSent(email: string | null) {
  try {
    if (email) localStorage.setItem(SENT_KEY, JSON.stringify({ email, sentAt: Date.now() }))
    else localStorage.removeItem(SENT_KEY)
  } catch {
    // only a convenience
  }
}

/** Login with a code by email, no password */
export function LoginForm({ email: first = '', onDone }: { email?: string; onDone?: () => void }) {
  const { accept } = useAuth()
  const [email, setEmail] = useState(() => sentRecently() || first)
  const [sent, setSent] = useState(() => !!sentRecently())
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const address = email.trim().toLowerCase()

  async function send() {
    setError('')
    setBusy(true)
    try {
      const { devCode } = await api.loginStart(address)
      rememberSent(address)
      setCode(devCode ?? '')
      setSent(true)
    } catch (e) {
      setError(errorText(e))
    }
    setBusy(false)
  }
  async function verify() {
    setError('')
    setBusy(true)
    try {
      const me = await api.loginVerify(address, code.replace(/\D/g, ''))
      rememberSent(null)
      accept(me)
      onDone?.()
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  if (!sent)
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
        We sent an email to <strong className="break-all">{address}</strong>. Type the code from the email here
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
        onClick={() => { rememberSent(null); setSent(false); setCode(''); setError('') }}
      >
        Wrong email, or no email? Try again
      </button>
    </form>
  )
}
