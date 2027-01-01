/** A row of choices to tap. One chosen (radio) or several (toggle) */
export function Chips<T extends string>({
  label,
  options,
  isOn,
  onTap,
  multi = false,
  big = false,
}: {
  label: string
  options: readonly { value: T; label: string }[]
  isOn: (v: T) => boolean
  onTap: (v: T) => void
  multi?: boolean
  big?: boolean
}) {
  return (
    <div className="flex flex-wrap gap-2" role={multi ? 'group' : 'radiogroup'} aria-label={label}>
      {options.map((o) => {
        const on = isOn(o.value)
        return (
          <button
            key={o.value}
            type="button"
            {...(multi ? { 'aria-pressed': on } : { role: 'radio', 'aria-checked': on })}
            onClick={() => onTap(o.value)}
            className={`min-h-11 rounded-full px-4 font-semibold transition-colors ${big ? 'text-base' : 'text-sm'} ${
              on ? 'bg-brand text-white' : 'bg-white text-ink ring-1 ring-line'
            }`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
