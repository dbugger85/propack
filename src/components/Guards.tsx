import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { useAuth } from '../lib/auth'
import { Button, Loading, Notice, Page } from './ui'

/** Logged in, but the server does not answer and there is nothing to show */
export function NoInternet({ retry, children = 'No answer. Check the internet and try again' }: { retry: () => void; children?: string }) {
  return (
    <Page>
      <Notice>{children}</Notice>
      <Button onClick={retry}>Try again</Button>
    </Page>
  )
}

export function RequireLogin({ children }: { children: ReactNode }) {
  const { status, needsLogin, email, household, refresh } = useAuth()
  const { pathname } = useLocation()
  if (status === 'loading') return <Loading />
  if (status === 'out' || (status === 'known' && needsLogin))
    return <Navigate to={`/login?next=${encodeURIComponent(pathname)}`} replace />
  if (status === 'known' && email && !household) return <NoInternet retry={() => void refresh()} />
  return <>{children}</>
}
export function RequireFamily({ children }: { children: ReactNode }) {
  const { household } = useAuth()
  return <RequireLogin>{household ? children : <Navigate to="/welcome" replace />}</RequireLogin>
}
