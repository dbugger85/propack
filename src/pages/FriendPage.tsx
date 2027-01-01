import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { NoInternet } from '../components/Guards'
import { LoginForm } from '../components/LoginForm'
import { Brand, Card, Loading, Notice, Page, Title } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { errorText } from '../lib/errors'
import { Welcome } from './WelcomePage'

/** A friend link: log in, then start a family of one's own. Opening it uses nothing up; making the family does */
export default function FriendPage() {
  const { code = '' } = useParams()
  const { status, checking, email, household, needsLogin, refresh } = useAuth()
  const [works, setWorks] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const check = useCallback(() => {
    setError(null)
    api.friendLinkWorks(code).then(() => setWorks(true), setError)
  }, [code])
  const has = !!household
  useEffect(() => { if (!has) check() }, [has, check])

  if (status === 'loading' || (status === 'known' && checking)) return <Loading />
  if (household && !needsLogin) return <Navigate to="/" replace />
  if (error instanceof ApiError && error.status === 404)
    return <Page><div className="pt-6 pb-2"><Brand /></div><Notice>{errorText(error)}</Notice><Link to="/" className="inline-flex min-h-11 items-center text-brand underline">Go to ProPack</Link></Page>
  if (error || (status === 'known' && !needsLogin)) return <NoInternet retry={() => { check(); void refresh() }} />
  if (!works) return <Loading />
  if (status === 'in') return <Welcome invite={code} />
  return (
    <Page>
      <div className="pt-6 pb-2"><Brand /></div>
      <Title>You are invited</Title>
      <p>ProPack makes a packing list that fits your trip and your family. Log in with your email to start your own family</p>
      <Card><LoginForm email={email} invite={code} /></Card>
      <p className="text-sm text-muted">No password. You get a code by email. The person who invited you does not see your trips</p>
    </Page>
  )
}
