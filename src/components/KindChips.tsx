import { useState } from 'react'
import { kindList } from '../lib/kinds'
import { useAuth } from '../lib/auth'
import { Chips } from './Chips'

const OTHER = 'other'

/** Choose a kind of trip. The hidden ones come out behind «Other» */
export function KindChips({ value, onChange, big = false }: { value: string; onChange: (id: string) => void; big?: boolean }) {
  const { household } = useAuth()
  const all = kindList(household).filter((k) => !k.removed)
  const hidden = all.filter((k) => k.hidden)
  // With nothing else to choose from they are simply shown
  const [open, setOpen] = useState(hidden.length === all.length)
  const toOption = (k: { id: string; name: string }) => ({ value: k.id, label: k.name })
  return (
    <div className="space-y-3">
      <Chips
        big={big} label="Kind of trip" isOn={(v) => v === value} onTap={(v) => { if (v === OTHER) setOpen((o) => !o); else onChange(v) }}
        options={[...all.filter((k) => !k.hidden).map(toOption), ...(hidden.length ? [{ value: OTHER, label: 'Other' }] : [])]}
      />
      {open && hidden.length > 0 && <Chips big={big} label="Other kinds of trips" options={hidden.map(toOption)} isOn={(v) => v === value} onTap={onChange} />}
    </div>
  )
}
