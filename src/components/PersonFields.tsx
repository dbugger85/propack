import type { AgeGroup } from '../engine/types'
import { AGE_LABEL, options } from '../lib/labels'
import { Chips } from './Chips'
import { Field, Input } from './ui'

export function PersonFields({ name, age, onName, onAge }: { name: string; age: AgeGroup; onName: (v: string) => void; onAge: (v: AgeGroup) => void }) {
  return (
    <div className="space-y-3">
      <Field label="Name">
        <Input value={name} maxLength={40} autoComplete="off" onChange={(e) => onName(e.target.value)} />
      </Field>
      <Chips label="Age group" options={options(AGE_LABEL)} isOn={(v) => v === age} onTap={onAge} />
    </div>
  )
}
