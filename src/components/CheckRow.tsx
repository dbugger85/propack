import type { ReactNode } from 'react'

/** «12 of 40 packed» with a thin bar */
export function PackedProgress({ done, total }: { done: number; total: number }) {
  const all = total > 0 && done === total
  return (
    <div className="space-y-1.5">
      <p className={`font-semibold ${all ? 'text-green-800' : ''}`}>
        {all ? `Everything is packed (${total} ${total === 1 ? 'item' : 'items'})` : `${done} of ${total} packed`}
      </p>
      <div className="h-2 overflow-hidden rounded-full bg-line/70">
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${all ? 'bg-green-700' : 'bg-brand'}`}
          style={{ width: `${total ? (done / total) * 100 : 0}%` }}
        />
      </div>
    </div>
  )
}

/** One row with a big tick circle. The whole row ticks; `menu` is a separate button at the end */
export function CheckRow({
  checked,
  onToggle,
  children,
  menu,
}: {
  checked: boolean
  onToggle: () => void
  children: ReactNode
  menu?: ReactNode
}) {
  return (
    <div className="flex items-center">
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        onClick={onToggle}
        className="flex min-h-12 min-w-0 flex-1 items-center gap-3 py-1.5 text-left"
      >
        <span
          aria-hidden
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-base font-bold transition-colors ${
            checked ? 'bg-brand text-white' : 'ring-2 ring-ink/25 ring-inset'
          }`}
        >
          {checked ? '✓' : ''}
        </span>
        <span className={`min-w-0 flex-1 break-words ${checked ? 'text-muted line-through decoration-ink/30' : ''}`}>{children}</span>
      </button>
      {menu}
    </div>
  )
}
