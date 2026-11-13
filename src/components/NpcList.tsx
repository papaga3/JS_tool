import { useMemo, useState, type FormEvent } from 'react'
import { useNpcs } from '../game/NpcContext'
import { npcsAt } from '../rules/npc'
import type { Location } from '../rules/location'

/**
 * The NPCs at the hero's location (left side of the location tab). For now NPCs are added by name and
 * carry notes; the NPC system will generate and use them later.
 */
export default function NpcList({ location }: { location: Location }) {
  const { npcs, addNpc, updateNpc, removeNpc } = useNpcs()
  const here = useMemo(() => npcsAt(npcs, location.id), [npcs, location.id])
  const [name, setName] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = here.find((n) => n.id === selectedId) ?? null

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    addNpc(name, location.id)
    setName('')
  }

  return (
    <aside className="npc-list" aria-label={`People in ${location.name}`}>
      <h2>People</h2>
      {here.length === 0 ? (
        <p className="npc-empty">No one known here yet.</p>
      ) : (
        <ul>
          {here.map((n) => (
            <li key={n.id} className={n.id === selectedId ? 'npc-selected' : undefined}>
              <button
                type="button"
                className="npc-name"
                aria-pressed={n.id === selectedId}
                onClick={() => setSelectedId((id) => (id === n.id ? null : n.id))}
              >
                {n.name}
              </button>
              <button
                type="button"
                className="npc-remove"
                aria-label={`Remove ${n.name}`}
                title="Remove"
                onClick={() => {
                  if (window.confirm(`Remove ${n.name}?`)) removeNpc(n.id)
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      {selected && (
        <label className="npc-notes">
          Notes on {selected.name}
          <textarea
            rows={4}
            value={selected.notes}
            onChange={(e) => updateNpc(selected.id, { notes: e.target.value })}
          />
        </label>
      )}
      <form className="npc-add" onSubmit={submit}>
        <input aria-label="New NPC name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" disabled={!name.trim()}>
          Add
        </button>
      </form>
    </aside>
  )
}
