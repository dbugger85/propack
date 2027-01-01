import { useId, useMemo, useState } from 'react'
import { normalise } from '../engine/keys'
import { STARTER } from '../engine/starter'

/** «Add item» field with suggestions from the starter list while typing */
export function AddItem({ label, placeholder = 'Add item', onAdd }: { label: string; placeholder?: string; onAdd: (name: string) => void }) {
  const [text, setText] = useState('')
  const id = useId()
  const hits = useMemo(() => {
    const q = normalise(text)
    if (q.length < 2) return []
    const starts = (s: string) => normalise(s).split(' ').some((w) => w.startsWith(q)) || normalise(s).startsWith(q)
    return STARTER.filter((s) => normalise(s.name) !== q && (starts(s.name) || s.aliases?.some(starts))).slice(0, 4)
  }, [text])
  const add = (name: string) => {
    if (!name.trim()) return
    onAdd(name)
    setText('')
  }
  return (
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); add(text) }}>
      {/* Above the field, so the phone's keyboard does not cover them */}
      {hits.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {hits.map((h) => (
            <button key={h.key} type="button" onClick={() => add(h.name)} className="min-h-11 rounded-full bg-brand-soft px-4 text-sm font-semibold text-brand">
              {h.name}
            </button>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <label htmlFor={id} className="sr-only">{label}</label>
        <input
          id={id} value={text} maxLength={60} placeholder={placeholder} autoComplete="off" enterKeyHint="done" onChange={(e) => setText(e.target.value)}
          className="min-h-12 w-full min-w-0 rounded-xl border border-line bg-white px-3 text-base outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
        />
        {text.trim() && <button type="submit" className="min-h-12 rounded-xl bg-brand px-4 font-semibold text-white">Add</button>}
      </div>
    </form>
  )
}
