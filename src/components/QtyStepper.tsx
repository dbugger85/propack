export function QtyStepper({
  value,
  onChange,
  min = 0,
  max,
  label,
}: {
  value: number
  onChange: (next: number) => void
  min?: number
  max: number
  label: string
}) {
  return (
    <div className="flex items-center gap-1" aria-label={`Number of ${label}`}>
      <button
        type="button"
        className="h-11 w-11 rounded-full glass-control text-2xl font-bold text-ink disabled:opacity-40"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        aria-label={`Fewer ${label}`}
      >
        −
      </button>
      <span className="w-8 text-center text-lg font-bold tabular-nums">{value}</span>
      <button
        type="button"
        className="h-11 w-11 rounded-full bg-brand text-2xl font-bold text-white disabled:opacity-40"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        aria-label={`More ${label}`}
      >
        +
      </button>
    </div>
  )
}
