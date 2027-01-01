// Light/dark mode. Follows the phone (auto) unless the button (components/ThemeButton.tsx) says light or dark; remembered on the phone.
// Sets <html data-mode="dark"> and the browser bar colour
import { useEffect, useState } from 'react'

const MODE_KEY = 'propack:mode'
export type Mode = 'auto' | 'light' | 'dark'

const dark = () => window.matchMedia?.('(prefers-color-scheme: dark)')

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null // private browsing without storage
  }
}

export function getMode(): Mode {
  const m = stored(MODE_KEY)
  return m === 'light' || m === 'dark' ? m : 'auto'
}

function applyMode() {
  const mode = getMode()
  const isDark = mode === 'dark' || (mode === 'auto' && !!dark()?.matches)
  const root = document.documentElement
  if (isDark) root.dataset.mode = 'dark'
  else delete root.dataset.mode
  // Both tags (light and dark, index.html) get the chosen colour, so the switch wins over the device's mode
  const colour = isDark ? '#0d1214' : '#e8eff1'
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', colour))
  // Android colours the strip at the bottom of the installed app from the manifest, which holds one fixed colour.
  // Two manifests with the same id are the same app, so the phone can pick up the other colour
  const manifest = document.querySelector('link[rel="manifest"]')
  const file = isDark ? '/manifest-dark.webmanifest' : '/manifest.webmanifest'
  if (manifest && manifest.getAttribute('href') !== file) manifest.setAttribute('href', file)
}

export function setMode(mode: Mode) {
  try {
    if (mode === 'auto') localStorage.removeItem(MODE_KEY)
    else localStorage.setItem(MODE_KEY, mode)
  } catch {
    // not remembered, but still applied for this visit
  }
  applyMode()
  window.dispatchEvent(new Event('propack-mode'))
}

export function applyTheme() {
  applyMode()
  dark()?.addEventListener?.('change', applyMode)
}

/** The current mode setting, for the switch */
export function useMode(): Mode {
  const [mode, set] = useState(getMode)
  useEffect(() => {
    const on = () => set(getMode())
    window.addEventListener('propack-mode', on)
    return () => window.removeEventListener('propack-mode', on)
  }, [])
  return mode
}
