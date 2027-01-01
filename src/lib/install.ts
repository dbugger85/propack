// Installing the app, from Trafikkvakt. Chrome and Android fire «beforeinstallprompt» once, early, so it
// is caught as soon as this file loads (main.tsx) and kept for our own button. iPhone has no such event:
// there we show how to do it
import { useSyncExternalStore } from 'react'

interface InstallPrompt extends Event {
  prompt: () => Promise<void>
}
let waiting: InstallPrompt | null = null
let justInstalled = false
const listeners = new Set<() => void>()
const tell = () => { for (const l of listeners) l() }

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  waiting = e as InstallPrompt
  tell()
})
window.addEventListener('appinstalled', () => {
  waiting = null
  justInstalled = true
  tell()
})

const installed = () =>
  justInstalled || window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

/** button = the browser can ask by itself; ios and menu = we explain how */
export function useInstall(): 'installed' | 'button' | 'ios' | 'menu' {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => { listeners.delete(l) } },
    () => (installed() ? 'installed' : waiting ? 'button' : isIos() ? 'ios' : 'menu'),
  )
}
export async function askToInstall() {
  const p = waiting
  waiting = null // it can be used once; the browser sends a new one if the answer was no
  tell()
  await p?.prompt()
}
