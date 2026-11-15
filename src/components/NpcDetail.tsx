import { useState } from 'react'
import { useNpcs } from '../game/NpcContext'
import type { Npc } from '../rules/npc'
import {
  describeDiscussion,
  describeMood,
  describeProfile,
  RELATIONSHIPS,
  RIVAL_ROLE_LABELS,
  rollDiscussion,
  rollMood,
  type Relationship,
} from '../rules/une'
import { uneTables } from '../data/uneTables'
import JobSelect from './JobSelect'
import { useAdventure } from '../game/AdventureContext'
import { dropMissingNpcs, type PlotSlot } from '../rules/plots'
import { roleClass } from './plotRoles'

/**
 * One NPC (mount with key={npc.id}): the UNE description, the relationship toward the hero (player's call) with a Mood roll for this
 * conversation, a Talk roll (bearing + focus: what they want to discuss), rival ties, and notes.
 */
type Props = { npc: Npc; all: Npc[]; onClose: () => void; role: PlotSlot | null }

export default function NpcDetail({ npc, all, onClose, role }: Props) {
  const { updateNpc, removeNpc } = useNpcs()
  const { updatePlot } = useAdventure()
  const [demeanor, setDemeanor] = useState('')
  // The name may be blank while typing; only a non-blank name is stored (blur restores it).
  const [nameDraft, setNameDraft] = useState(npc.name)
  const demeanors = uneTables().bearing.map((b) => b.demeanor)
  const nameOf = (id: string) => all.find((n) => n.id === id)?.name ?? 'someone'

  // Rolled here, outside the state updater, so a StrictMode re-run can't reroll.
  const rollMoodNow = () => {
    const m = rollMood(npc.relationship)
    updateNpc(npc.id, { lastMood: { mood: m.mood, log: describeMood(npc.relationship, m) } })
  }
  const talk = () => {
    const tables = uneTables()
    const d = rollDiscussion(tables, undefined, demeanors.includes(demeanor) ? demeanor : undefined)
    updateNpc(npc.id, { lastDiscussion: d })
  }

  return (
    <section className="npc-detail" aria-label={npc.name}>
      <header className="npc-detail-head">
        <input
          aria-label="NPC name"
          value={nameDraft}
          onChange={(e) => {
            setNameDraft(e.target.value)
            if (e.target.value.trim()) updateNpc(npc.id, { name: e.target.value })
          }}
          onBlur={() => setNameDraft(npc.name)}
        />
        <button type="button" className="npc-remove" aria-label="Close" title="Close" onClick={onClose}>
          ×
        </button>
      </header>

      {role && <p className={`role-banner ${roleClass(role)}`}>{role.label}</p>}

      <label className="npcgen-name">
        Job
        <JobSelect value={npc.job} onChange={(job) => updateNpc(npc.id, { job })} />
      </label>

      {npc.profile && <p className="npcgen-sentence">{describeProfile(npc.profile)}</p>}

      {npc.rival && (
        <div className="npc-rival">
          <p>
            <strong>Rival {RIVAL_ROLE_LABELS[npc.rival.role].toLowerCase()}</strong>, usually{' '}
            <strong>{npc.rival.bearing.word}</strong> ({npc.rival.bearing.demeanor}) toward you.
          </p>
        </div>
      )}
      {npc.relations.length > 0 && (
        <ul className="npc-relations">
          {npc.relations.map((r) => (
            <li key={r.npcId}>
              {r.relationship}
              {r.mood ? ` and ${r.mood}` : ''} toward {nameOf(r.npcId)}
            </li>
          ))}
        </ul>
      )}

      <div className="npc-row">
        <label>
          Toward you
          <select
            value={npc.relationship}
            onChange={(e) => updateNpc(npc.id, { relationship: e.target.value as Relationship })}
            title="The long-term relationship. It rarely changes, and only for a strong in-game reason."
          >
            {RELATIONSHIPS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={rollMoodNow} title="Roll their mood for this conversation">
          Mood
        </button>
      </div>
      {npc.lastMood && (
        <p className="npc-result">
          <strong>{npc.lastMood.mood}</strong>
          <span className="npc-log-line">{npc.lastMood.log}</span>
        </p>
      )}

      <div className="npc-row">
        <label>
          Demeanor
          <select value={demeanor} onChange={(e) => setDemeanor(e.target.value)} title="Pick one if the facts decide it">
            <option value="">random</option>
            {demeanors.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={talk} title="What do they want to talk about?">
          Talk
        </button>
      </div>
      {npc.lastDiscussion && (
        <p className="npc-result">
          <strong>{describeDiscussion(npc.lastDiscussion)}</strong>
          <span className="npc-log-line">{npc.lastDiscussion.log}</span>
        </p>
      )}

      <label className="npc-notes">
        Notes
        <textarea rows={4} value={npc.notes} onChange={(e) => updateNpc(npc.id, { notes: e.target.value })} />
      </label>

      <button
        type="button"
        className="npc-delete"
        onClick={() => {
          if (window.confirm(`Remove ${npc.name}?`)) {
            removeNpc(npc.id)
            updatePlot((p) => dropMissingNpcs(p, (id) => id !== npc.id)) // their plot role opens again
            onClose()
          }
        }}
      >
        Remove NPC
      </button>
    </section>
  )
}
