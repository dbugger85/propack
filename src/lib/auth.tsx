// Who is logged in, and their family. The login itself is a cookie the app cannot read.
//   loading  not known yet
//   in       the server said yes
//   known    someone is logged in on this phone, and the server has not answered yet, cannot be reached,
//            or says the login ended (needsLogin). Saved trips are shown, and changes wait on the phone
//   out      nobody
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, ApiError } from './api'
import { savedFor } from './saved'
import type { Household, Me, Person } from './types'

const USER_KEY = 'propack:user'
/** Logged out without internet: the server is told at the next chance */
const LOGOUT_KEY = 'propack:logout-pending'
const KEEP = ['propack:mode', 'propack:install-later', LOGOUT_KEY]
type Status = 'loading' | 'in' | 'known' | 'out'

interface AuthState {
  status: Status
  needsLogin: boolean
  /** The first answer has not come yet */
  checking: boolean
  email: string
  /** My own person id */
  me: string
  household: Household | null
  people: Person[]
  /** May send links that let friends start their own family */
  mayInviteFriends: boolean
  /** After login, or when the server sent a fresh «me» */
  accept: (me: Me) => void
  refresh: () => Promise<void>
  logOut: () => Promise<void>
  /** Everything was deleted: forget this phone's login */
  forget: () => void
}
const AuthContext = createContext<AuthState | null>(null)

function savedEmail(): string {
  try {
    return (JSON.parse(localStorage.getItem(USER_KEY) ?? 'null') as { email: string } | null)?.email ?? ''
  } catch {
    return ''
  }
}
function clearPersonal() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('propack:') && !KEEP.includes(k)) localStorage.removeItem(k)
  } catch {
    // storage blocked: nothing was saved either
  }
}

const savedMe = (): Me | null => {
  const email = savedEmail()
  return email ? savedFor(email).read<Me>('me') : null
}
const logoutPending = () => {
  try {
    return localStorage.getItem(LOGOUT_KEY) !== null
  } catch {
    return false
  }
}
function setLogoutPending(on: boolean) {
  try {
    if (on) localStorage.setItem(LOGOUT_KEY, '1')
    else localStorage.removeItem(LOGOUT_KEY)
  } catch {
    // storage blocked
  }
}
/** Nobody answered, or the server is in trouble */
const noAnswer = (e: unknown) => !(e instanceof ApiError) || e.status === 0 || e.status >= 500

export function AuthProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Me | null>(savedMe)
  const [status, setStatus] = useState<Status>(() => (data?.household ? 'known' : 'loading'))
  const [needsLogin, setNeedsLogin] = useState(false)
  const [checking, setChecking] = useState(true)

  const accept = useCallback((me: Me) => {
    // Someone else on the same phone: remove what the first one left
    if (savedEmail() && savedEmail() !== me.email) clearPersonal()
    // Another family now, or none: the old one's trips are not ours any more
    const before = savedFor(me.email).read<Me>('me')
    if (before?.household && before.household.id !== me.household?.id) clearPersonal()
    setLogoutPending(false)
    savedFor(me.email).write('me', me)
    try {
      localStorage.setItem(USER_KEY, JSON.stringify({ email: me.email }))
    } catch {
      // not remembered; the cookie still works
    }
    setData(me)
    setNeedsLogin(false)
    setStatus('in')
  }, [])
  const forget = useCallback(() => {
    clearPersonal()
    setData(null)
    setNeedsLogin(false)
    setStatus('out')
  }, [])
  const refresh = useCallback(async () => {
    if (logoutPending()) {
      setStatus('out')
      try {
        await api.logout()
        setLogoutPending(false)
      } catch (e) {
        // «Not logged in» is also an answer: it is done. Otherwise at the next start, or when the internet is back
        if (!noAnswer(e)) setLogoutPending(false)
      }
      return setChecking(false)
    }
    try {
      accept(await api.me())
    } catch (e) {
      const ended = e instanceof ApiError && e.status === 401
      if (ended && !savedEmail()) setStatus('out')
      else {
        setNeedsLogin(ended)
        setStatus('known')
      }
    }
    setChecking(false)
  }, [accept])
  const logOut = useCallback(async () => {
    try {
      await api.logout()
    } catch (e) {
      if (noAnswer(e)) setLogoutPending(true)
    }
    forget()
  }, [forget])

  useEffect(() => void refresh(), [refresh])
  // No answer last time: ask again when there is a chance of one
  const waiting = (status === 'known' && !needsLogin && !checking) || status === 'out'
  useEffect(() => {
    if (!waiting) return
    const again = () => { if (document.visibilityState === 'visible' && (status === 'known' || logoutPending())) void refresh() }
    const timer = setInterval(again, 20_000)
    window.addEventListener('online', again)
    document.addEventListener('visibilitychange', again)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', again)
      document.removeEventListener('visibilitychange', again)
    }
  }, [waiting, status, refresh])

  const value = useMemo<AuthState>(() => {
    const family = data?.household ? data : null
    return {
      status, needsLogin, checking, email: data?.email ?? savedEmail(), me: family?.me ?? '', household: family?.household ?? null,
      people: family?.people ?? [], mayInviteFriends: family?.mayInviteFriends ?? false, accept, refresh, logOut, forget,
    }
  }, [status, needsLogin, checking, data, accept, refresh, logOut, forget])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// oxlint-disable-next-line react/only-export-components
export function useAuth(): AuthState {
  const c = useContext(AuthContext)
  if (!c) throw new Error('AuthProvider is missing')
  return c
}
