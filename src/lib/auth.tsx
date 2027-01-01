// Who is logged in, and their family. The login itself is a cookie the app cannot read.
//   loading  not known yet
//   in       the server said yes
//   known    someone is logged in on this phone, but the server cannot be reached (or says the login
//            ended: needsLogin). Phase 3 shows saved trips in this state
//   out      nobody
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, ApiError } from './api'
import type { Household, Me, Person } from './types'

const USER_KEY = 'propack:user'
type Status = 'loading' | 'in' | 'known' | 'out'

interface AuthState {
  status: Status
  needsLogin: boolean
  email: string
  /** My own person id */
  me: string
  household: Household | null
  people: Person[]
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
    for (const k of Object.keys(localStorage)) if (k.startsWith('propack:') && k !== 'propack:mode') localStorage.removeItem(k)
  } catch {
    // storage blocked: nothing was saved either
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading')
  const [needsLogin, setNeedsLogin] = useState(false)
  const [data, setData] = useState<Me | null>(null)

  const accept = useCallback((me: Me) => {
    // Someone else on the same phone: remove what the first one left
    if (savedEmail() && savedEmail() !== me.email) clearPersonal()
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
    try {
      accept(await api.me())
    } catch (e) {
      const ended = e instanceof ApiError && e.status === 401
      if (ended && !savedEmail()) return setStatus('out')
      setNeedsLogin(ended)
      setStatus('known')
    }
  }, [accept])
  const logOut = useCallback(async () => {
    await api.logout()
    forget()
  }, [forget])

  useEffect(() => void refresh(), [refresh])

  const value = useMemo<AuthState>(() => {
    const family = data?.household ? data : null
    return {
      status, needsLogin, email: data?.email ?? savedEmail(), me: family?.me ?? '', household: family?.household ?? null,
      people: family?.people ?? [], accept, refresh, logOut, forget,
    }
  }, [status, needsLogin, data, accept, refresh, logOut, forget])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// oxlint-disable-next-line react/only-export-components
export function useAuth(): AuthState {
  const c = useContext(AuthContext)
  if (!c) throw new Error('AuthProvider is missing')
  return c
}
