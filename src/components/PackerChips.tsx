import type { Person } from '../lib/types'
import { Chips } from './Chips'

const NOBODY = 'nobody'
/** Who packs something: anyone on the trip except babies, or not decided. undefined = nothing chosen yet */
export function PackerChips({ people, value, onPick }: { people: Person[]; value: string | null | undefined; onPick: (id: string | null) => void }) {
  return (
    <Chips
      label="Who packs it" options={[...people.filter((p) => p.age_group !== 'baby').map((p) => ({ value: p.id, label: p.name })), { value: NOBODY, label: 'Not decided' }]}
      isOn={(v) => value !== undefined && v === (value ?? NOBODY)} onTap={(v) => onPick(v === NOBODY ? null : v)}
    />
  )
}
