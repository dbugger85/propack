import { setMode, useMode, type Mode } from '../lib/theme'

const LABEL: Record<Mode, string> = { auto: 'As the phone', light: 'Light', dark: 'Dark' }
const NEXT: Record<Mode, Mode> = { auto: 'light', light: 'dark', dark: 'auto' }

/** Top right on every page, as in Substitutor and Trafikkvakt. Each tap: as the phone → light → dark */
export function ThemeButton() {
  const mode = useMode()
  return (
    <button
      type="button" onClick={() => setMode(NEXT[mode])} title={LABEL[mode]} aria-label={`Colours: ${LABEL[mode]}. Tap to change`}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted active:bg-line/40"
    >
      <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {mode === 'light' ? (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
          </>
        ) : mode === 'dark' ? (
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        ) : (
          <>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" />
          </>
        )}
      </svg>
    </button>
  )
}
