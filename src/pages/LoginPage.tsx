import { Navigate, useSearchParams } from 'react-router'
import { LoginForm } from '../components/LoginForm'
import { ThemeButton } from '../components/ThemeButton'
import { Brand, Card, Loading, Notice, Page } from '../components/ui'
import { useAuth } from '../lib/auth'
import { useSyncState } from '../sync/SyncProvider'

export default function LoginPage() {
  const { status, needsLogin, email } = useAuth()
  const unsent = useSyncState().queue.length
  const [params] = useSearchParams()
  const asked = params.get('next') ?? '/'
  // Only pages in this app, never another site
  const next = /^\/(?![/\\])/.test(asked) ? asked : '/'
  if (status === 'loading') return <Loading />
  if (status === 'in' || (status === 'known' && !needsLogin)) return <Navigate to={next} replace />
  return (
    <Page>
      <div className="flex items-center justify-between pt-6 pb-2"><Brand /><ThemeButton /></div>
      <p className="text-lg">A packing list that fits your trip and your family</p>
      {needsLogin && unsent > 0 && <Notice>{`Log in again to send your ${unsent === 1 ? 'change' : `${unsent} changes`}`}</Notice>}
      <Card><LoginForm email={email} /></Card>
      <p className="text-sm text-muted">No password. You get a code by email, and stay logged in on this phone</p>
    </Page>
  )
}
