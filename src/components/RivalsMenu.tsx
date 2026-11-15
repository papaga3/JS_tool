import { useEffect, useRef, useState } from 'react'
import {
  assignRivalRole,
  describeProfile,
  generateRivals,
  profileTitle,
  RELATIONSHIPS,
  RIVAL_ROLE_LABELS,
  RIVAL_ROLES,
  setRivalPairRelationship,
  type Relationship,
  type RivalParty,
  type RivalRole,
} from '../rules/une'
import { npcsFromRivals, type Npc } from '../rules/npc'
import type { Location } from '../rules/location'
import { uneTables } from '../data/uneTables'
import { allJobs } from '../data/npcData'
import { rollJob } from '../rules/jobs'
import JobSelect from './JobSelect'
import './CharacterCreator.css'

type Props = {
  open: boolean
  onClose: () => void
  location: Location
  onAdd: (npcs: Npc[]) => void
}

/**
 * UNE Rivals: three NPCs (leader, second, lackey; power by role), their usual bearing toward the hero, and
 * how each pair regards each other (relationship chosen, mood rolled, reciprocated).
 */
export default function RivalsMenu({ open, onClose, location, onAdd }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [party, setParty] = useState<RivalParty | null>(null)
  const [names, setNames] = useState<string[]>(['', '', ''])
  const [jobs, setJobs] = useState<(string | null)[]>([null, null, null])
  const rollJobs = () => setJobs([0, 1, 2].map(() => rollJob(allJobs())))

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      setParty(generateRivals(uneTables()))
      setNames(['', '', ''])
      rollJobs()
      dialog.showModal()
    }
    if (!open && dialog.open) dialog.close()
  }, [open])

  const label = (i: number) => (party ? names[i].trim() || profileTitle(party.rivals[i].profile) : '')
  const setRole = (i: number, role: RivalRole) => setParty((p) => (p ? assignRivalRole(p, i, role) : p))
  const setRelationship = (pair: number, rel: Relationship) => {
    if (!party) return
    setParty(setRivalPairRelationship(party, pair, rel)) // rolled here, not in an updater (StrictMode)
  }

  return (
    <dialog
      ref={dialogRef}
      className="shop creator"
      aria-labelledby="rivals-title"
      onClose={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <header className="shop-header">
        <h2 id="rivals-title">Rivals</h2>
        <span className="shop-purse">In {location.name}</span>
        <button type="button" className="shop-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </header>

      {party && (
        <div className="shop-panel npcgen">
          <p className="creator-help">
            Not enemies: competition. The leader is a bit stronger than you, the second about equal, the lackey
            weaker.
          </p>
          {party.rivals.map((r, i) => (
            <section key={i} className="npcgen-rival">
              <div className="npcgen-rival-head">
                <select
                  aria-label={`Role of ${label(i)}`}
                  value={r.role}
                  onChange={(e) => setRole(i, e.target.value as RivalRole)}
                >
                  {RIVAL_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {RIVAL_ROLE_LABELS[role]}
                    </option>
                  ))}
                </select>
                <input
                  aria-label={`Name of rival ${i + 1}`}
                  value={names[i]}
                  placeholder={profileTitle(r.profile)}
                  onChange={(e) => setNames((n) => n.map((x, j) => (j === i ? e.target.value : x)))}
                />
              </div>
              <p className="npcgen-sentence">{describeProfile(r.profile)}</p>
              <label className="npcgen-name">
                Job
                <JobSelect
                  label={`Job of ${label(i)}`}
                  value={jobs[i]}
                  onChange={(job) => setJobs((js) => js.map((x, j) => (j === i ? job : x)))}
                />
              </label>
              <p>
                Usually toward you: <strong>{r.bearing.word}</strong> ({r.bearing.demeanor})
              </p>
            </section>
          ))}
          <h3>Between them</h3>
          <ul className="npcgen-pairs">
            {party.pairs.map((p, i) => (
              <li key={i}>
                <span>
                  {label(p.a)} ↔ {label(p.b)}:
                </span>
                <select
                  aria-label={`Relationship between ${label(p.a)} and ${label(p.b)}`}
                  value={p.relationship}
                  onChange={(e) => setRelationship(i, e.target.value as Relationship)}
                >
                  {RELATIONSHIPS.map((rel) => (
                    <option key={rel} value={rel}>
                      {rel}
                    </option>
                  ))}
                </select>
                <span title={`d100 = ${p.mood.roll}${p.mood.rerolled.length ? `, rerolled ${p.mood.rerolled.join(', ')}` : ''}`}>
                  and <strong>{p.mood.mood}</strong>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <footer className="creator-footer">
        <button
          type="button"
          onClick={() => {
            setParty(generateRivals(uneTables()))
            rollJobs()
          }}
        >
          Reroll all
        </button>
        <button
          type="button"
          className="creator-primary"
          disabled={!party}
          onClick={() => party && onAdd(npcsFromRivals(party, location.id, { names, jobs }))}
        >
          Add rivals to {location.name}
        </button>
      </footer>
    </dialog>
  )
}
