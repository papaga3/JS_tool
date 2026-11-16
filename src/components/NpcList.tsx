import { useMemo, useState, type FormEvent } from 'react'
import { useNpcs } from '../game/NpcContext'
import { useRLevel } from '../game/useRLevel'
import { npcsAt } from '../rules/npc'
import { RIVAL_ROLE_LABELS } from '../rules/une'
import type { PlotSlot } from '../rules/plots'
import { roleClass } from './plotRoles'
import type { Location } from '../rules/location'
import { uneTablesOrigin } from '../data/uneTables'
import { allJobs } from '../data/npcData'
import { jobName } from '../rules/jobs'
import NpcGeneratorMenu from './NpcGeneratorMenu'
import RivalsMenu from './RivalsMenu'

type Props = {
  location: Location
  selectedId: string | null
  onSelect: (id: string | null) => void
  /** Plot roles of NPCs in the running urban adventure (shown as tags). */
  roles: ReadonlyMap<string, PlotSlot>
}

/**
 * The NPCs at the hero's location (left side of the location tab): generate one with UNE, roll a rival
 * party, or add one by name. Clicking a name opens it.
 */
export default function NpcList({ location, selectedId, onSelect, roles }: Props) {
  const { npcs, addNpc, addNpcs } = useNpcs()
  const { rLevel, reason: rLevelReason } = useRLevel()
  const here = useMemo(() => npcsAt(npcs, location.id), [npcs, location.id])
  const [name, setName] = useState('')
  const [menu, setMenu] = useState<'npc' | 'rivals' | null>(null)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    addNpc(name, location.id)
    setName('')
  }

  return (
    <aside className="npc-list" aria-label={`People in ${location.name}`}>
      <h2>People</h2>
      <div className="npc-actions">
        <button type="button" onClick={() => setMenu('npc')}>
          Generate NPC
        </button>
        <button type="button" onClick={() => setMenu('rivals')}>
          Rivals
        </button>
      </div>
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
                onClick={() => onSelect(n.id === selectedId ? null : n.id)}
              >
                {n.name}
                {n.job && <span className="npc-job">{jobName(allJobs(), n.job)}</span>}
                {roles.get(n.id) && (
                  <span className={`role-badge role-badge-small ${roleClass(roles.get(n.id)!)}`}>
                    {roles.get(n.id)!.label}
                  </span>
                )}
                {n.rival && <span className="npc-tag">{RIVAL_ROLE_LABELS[n.rival.role]}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="npc-add" onSubmit={submit}>
        <input aria-label="New NPC name" placeholder="Add by name" value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" disabled={!name.trim()}>
          Add
        </button>
      </form>
      {uneTablesOrigin() === 'placeholder' && (
        <p className="npc-placeholder" title="Put your UNE transcription in ref/une/une.json (see src/data/une/README.md)">
          Using the app's own word tables (not UNE's).
        </p>
      )}

      <NpcGeneratorMenu
        open={menu === 'npc'}
        onClose={() => setMenu(null)}
        location={location}
        rLevel={rLevel}
        rLevelReason={rLevelReason}
        onAdd={(npc) => {
          addNpcs([npc])
          onSelect(npc.id)
          setMenu(null)
        }}
      />
      <RivalsMenu
        open={menu === 'rivals'}
        onClose={() => setMenu(null)}
        location={location}
        onAdd={(rivals) => {
          addNpcs(rivals)
          onSelect(rivals[0]?.id ?? null)
          setMenu(null)
        }}
      />
    </aside>
  )
}
