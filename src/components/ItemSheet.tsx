import { useState } from 'react'
import type { Category } from '../engine/types'
import { CATEGORY_LABEL, options } from '../lib/labels'
import type { ItemFields, ItemRow, Person } from '../lib/types'
import { Chips } from './Chips'
import { QtyStepper } from './QtyStepper'
import { Sheet } from './Sheet'
import { Button, Field, Input } from './ui'

/** Everything about one item. Changes are saved as they are made; the name when the sheet closes */
export function ItemSheet({ item, people, onChange, onRemove, onClose }: {
  item: ItemRow
  people: Person[]
  onChange: (set: Partial<ItemFields>) => void
  onRemove: () => void
  onClose: () => void
}) {
  const [name, setName] = useState(item.name)
  const [showCategory, setShowCategory] = useState(false)
  const saveName = () => {
    const n = name.trim().replace(/\s+/g, ' ')
    if (n && n !== item.name) onChange({ name: n })
  }
  const close = () => { saveName(); onClose() }
  const SHARED = 'shared'
  return (
    <Sheet title={item.name} onClose={close}>
      <Field label="Name">
        <Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') close() }} />
      </Field>
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold">How many</span>
        <QtyStepper value={item.qty} min={1} max={99} label={item.name} onChange={(qty) => onChange({ qty })} />
      </div>
      <div className="space-y-2">
        <p className="text-sm font-semibold">Who is it for?</p>
        <Chips
          label="Who is it for" options={[...people.map((p) => ({ value: p.id, label: p.name })), { value: SHARED, label: 'Shared' }]}
          isOn={(v) => v === (item.person_id ?? SHARED)}
          onTap={(v) => { const person_id = v === SHARED ? null : v; if (person_id !== item.person_id) onChange({ person_id }) }}
        />
      </div>
      <div className="space-y-2">
        <button type="button" className="min-h-11 text-left text-sm" aria-expanded={showCategory} onClick={() => setShowCategory((s) => !s)}>
          <span className="font-semibold">Group: </span>
          <span className="text-brand underline">{CATEGORY_LABEL[item.category]}</span>
        </button>
        {showCategory && (
          <Chips<Category> label="Group" options={options(CATEGORY_LABEL)} isOn={(v) => v === item.category} onTap={(category) => { onChange({ category }); setShowCategory(false) }} />
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="danger" onClick={onRemove}>Remove</Button>
        <Button onClick={close}>Done</Button>
      </div>
    </Sheet>
  )
}
