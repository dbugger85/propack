import { useEffect, type ReactNode } from 'react'
import { useVisibleArea } from '../lib/viewport'

/** A panel that slides up from the bottom on phones (a dialog on wider screens). Closes with Esc or a tap outside */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  // Above the on-screen keyboard: the overlay covers only the visible part of the screen
  const area = useVisibleArea()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="fixed inset-x-0 top-0 bottom-0 z-40 flex items-end justify-center bg-ink/40 p-3 sm:items-center" style={area} onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-full w-full max-w-md space-y-4 overflow-y-auto rounded-[20px] bg-white p-5 shadow-card ring-1 ring-line"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-bold">{title}</h2>
          <button type="button" onClick={onClose} className="-mt-1 -mr-2 h-11 w-11 rounded-full text-2xl leading-none text-muted" aria-label="Close">
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
