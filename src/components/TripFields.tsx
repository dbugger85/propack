// The choices about a trip, shared by «New trip» and «Edit trip»
import type { Climate } from '../engine/types'
import { CLIMATE_LABEL, options } from '../lib/labels'
import type { Person, TripSettings } from '../lib/types'
import { addDays } from '../lib/format'
import { Chips } from './Chips'
import { Field, Input } from './ui'

export function DateFields({ start, end, onChange }: { start: string; end: string; onChange: (start: string, end: string) => void }) {
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-3">
        <Field label="From">
          {/* Moving the start moves the end along, so the trip keeps its length */}
          <Input
            type="date" value={start}
            onChange={(e) => {
              const v = e.target.value
              const length = start && end ? Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) : 2
              onChange(v, v && length >= 0 ? addDays(v, length) : end)
            }}
          />
        </Field>
        <Field label="To">
          <Input type="date" value={end} min={start} onChange={(e) => onChange(start, e.target.value)} />
        </Field>
      </div>
      {start && end && end < start && <p className="text-sm text-red-700">The trip ends before it starts</p>}
    </div>
  )
}

export function WhoField({ people, chosen, onChange }: { people: Person[]; chosen: string[]; onChange: (ids: string[]) => void }) {
  return (
    <Chips
      label="Who is coming" multi options={people.map((p) => ({ value: p.id, label: p.name }))} isOn={(v) => chosen.includes(v)}
      onTap={(v) => onChange(chosen.includes(v) ? chosen.filter((x) => x !== v) : [...chosen, v])}
    />
  )
}

const EXTRAS = [
  { value: 'driving', label: 'Driving' },
  { value: 'flying', label: 'Flying' },
  { value: 'abroad', label: 'Abroad' },
  { value: 'swimming', label: 'Swimming' },
  { value: 'laundry', label: 'Washing machine there' },
] as const

export function SettingsFields({ value, onChange }: { value: TripSettings; onChange: (v: TripSettings) => void }) {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="text-sm font-semibold">Weather</p>
        <Chips<Climate> label="Weather" options={options(CLIMATE_LABEL)} isOn={(v) => v === value.climate} onTap={(climate) => onChange({ ...value, climate })} />
      </div>
      <div className="space-y-2">
        <p className="text-sm font-semibold">Tap what fits</p>
        <Chips label="Extras" multi options={EXTRAS} isOn={(v) => value[v]} onTap={(v) => onChange({ ...value, [v]: !value[v] })} />
      </div>
    </div>
  )
}
