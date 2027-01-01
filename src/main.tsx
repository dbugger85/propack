import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './lib/install'
import { applyTheme } from './lib/theme'
import './index.css'

applyTheme()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
// The app started: the «could not start» message in index.html is no longer needed
document.getElementById('cant-start')?.remove()
// The offline copy. Only in the built app, and only over https or on localhost
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => {}))
