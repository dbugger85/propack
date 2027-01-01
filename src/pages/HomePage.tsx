import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { PackedProgress } from '../components/CheckRow'
import { InstallCard } from '../components/InstallCard'
import { NoInternet } from '../components/Guards'
import { ThemeButton } from '../components/ThemeButton'
import { Brand, Button, Card, Loading, Notice, Page } from '../components/ui'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { addDays, dateRange, today } from '../lib/format'
import { TRIP_TYPE_LABEL } from '../lib/labels'
import { savedFor } from '../lib/saved'
import type { TripSummary } from '../lib/types'
import { useSync, useSyncState } from '../sync/SyncProvider'

export default function HomePage() {
  const go = useNavigate()
  const { email } = useAuth()
  const sync = useSync()
  useSyncState() // unsent ticks are counted in below
  const [trips, setTrips] = useState(() => savedFor(email).read<TripSummary[]>('trips'))
  /** From last time; the new one is on its way */
  const [old, setOld] = useState(true)
  const [failed, setFailed] = useState(false)
  const load = useCallback(async () => {
    try {
      const { trips } = await api.trips()
      setTrips(trips)
      setOld(false)
      setFailed(false)
      savedFor(email).write('trips', trips)
      sync?.tidy(trips, addDays(today(), -30))
    } catch {
      setFailed(true)
    }
  }, [email, sync])
  useEffect(() => {
    void load()
    const onShow = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', onShow)
    window.addEventListener('online', onShow)
    return () => {
      document.removeEventListener('visibilitychange', onShow)
      window.removeEventListener('online', onShow)
    }
  }, [load])

  useEffect(() => {
    if (!failed) return
    const t = setInterval(() => void load(), 15_000)
    return () => clearInterval(t)
  }, [failed, load])

  const now = today()
  const real = trips?.filter((t) => !t.imported).map((t) => sync?.counted(t, old) ?? t) ?? [] // pasted old lists live under Settings
  const coming = real.filter((t) => t.end_date >= now)
  const earlier = real.filter((t) => t.end_date < now).reverse()
  // Asked once, for a trip that was really packed for, while it is still remembered
  const ask = earlier.find((t) => !t.reviewed_at && t.packed > 0 && t.end_date >= addDays(now, -60))
  return (
    <>
      <header className="sticky top-0 z-10 border-b border-line/70 bg-cream/90">
        <div className="mx-auto flex max-w-xl items-center justify-between px-4 py-3">
          <Brand />
          <nav className="-mr-2 flex items-center text-sm font-semibold text-brand">
            <Link to="/family" className="flex min-h-11 items-center px-2">Family</Link>
            <Link to="/settings" className="flex min-h-11 items-center px-2">Settings</Link>
            <ThemeButton />
          </nav>
        </div>
      </header>
      {!trips ? (failed ? <NoInternet retry={() => void load()} /> : <Loading />) : (
        <Page>
          {failed && <Notice>Offline. Trips you have opened on this phone still work</Notice>}
          <Button className="w-full" disabled={failed} onClick={() => void go('/new')}>{failed ? 'New trip needs internet' : 'New trip'}</Button>
          {!real.length && <p className="py-6 text-center text-muted">No trips yet. Make your first list in a minute</p>}
          {ask && (
            <Link to={`/trip/${ask.id}/review`} className="block">
              <Card className="space-y-1">
                <h2 className="text-lg font-bold">How did it go?</h2>
                <p className="text-sm text-muted">{ask.name}. One minute now makes the next list better</p>
                <p className="font-semibold text-brand">Tell the app</p>
              </Card>
            </Link>
          )}
          {real.length > 0 && <InstallCard canHide />}
          {coming.length > 0 && <TripList title="Coming up" trips={coming} />}
          {earlier.length > 0 && <TripList title="Earlier" trips={earlier} />}
        </Page>
      )}
    </>
  )
}
function TripList({ title, trips }: { title: string; trips: TripSummary[] }) {
  return (
    <section className="space-y-3">
      <h2 className="pt-2 font-display text-xl uppercase tracking-wide">{title}</h2>
      {trips.map((t) => (
        <Link key={t.id} to={`/trip/${t.id}`} className="block">
          <Card className="space-y-3">
            <div>
              <h3 className="text-lg font-bold break-words">{t.name}</h3>
              <p className="text-sm text-muted">{dateRange(t.start_date, t.end_date)} · {TRIP_TYPE_LABEL[t.trip_type]}</p>
            </div>
            <PackedProgress done={t.packed} total={t.total} />
          </Card>
        </Link>
      ))}
    </section>
  )
}
