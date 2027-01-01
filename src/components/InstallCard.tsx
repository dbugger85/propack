import { useState } from 'react'
import { askToInstall, useInstall } from '../lib/install'
import { Button, Card } from './ui'

const LATER = 'propack:install-later'

/** «Install the app». On the front page it can be put away; in Settings it stays until the app is installed */
export function InstallCard({ canHide = false }: { canHide?: boolean }) {
  const how = useInstall()
  const [hidden, setHidden] = useState(() => {
    try {
      return canHide && localStorage.getItem(LATER) !== null
    } catch {
      return false
    }
  })
  // On the front page only where it is easy: a button, or the iPhone steps
  if (how === 'installed' || hidden || (canHide && how === 'menu')) return null
  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">Install the app</h2>
      <p className="text-sm text-muted">
        ProPack gets its own icon on the home screen, and your lists open without internet
      </p>
      {how === 'button' && <Button variant={canHide ? 'secondary' : 'primary'} className="w-full" onClick={() => void askToInstall()}>Install</Button>}
      {how === 'ios' && <p>In Safari, tap the Share button (a square with an arrow) and choose «Add to Home Screen». Then log in once in the new app</p>}
      {how === 'menu' && <p>Open the browser's menu and choose «Install app» or «Add to Home screen»</p>}
      {canHide && (
        <button
          type="button" className="min-h-11 text-sm text-brand underline"
          onClick={() => {
            setHidden(true)
            try { localStorage.setItem(LATER, '1') } catch { /* then it comes back next time */ }
          }}
        >
          Not now
        </button>
      )}
    </Card>
  )
}
