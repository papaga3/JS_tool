import { useEffect, useRef, useState } from 'react'
import {
  describeProfile,
  generateProfile,
  profileTitle,
  R_LEVEL_NAMES,
  type GeneratedProfile,
  type PowerLevel,
  type RLevel,
} from '../rules/une'
import { npcFromProfile, type Npc } from '../rules/npc'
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
  /** From the adventure's threat (3 + T − hero level), Standard without an adventure. */
  rLevel: RLevel
  rLevelReason: string
  onAdd: (npc: Npc) => void
  /** When drawing a plot role: shown as a banner ("Antagonist"), and the Add button's text. */
  role?: { label: string; className: string; addText: string }
  /** A plot role may need a minimum power (e.g. "Culprit's status"). */
  minPower?: PowerLevel | null
}

/**
 * UNE NPC Creator: concept (modifier + noun), power level against the R-level, and three motivations.
 * Rolled when the menu opens; Reroll rolls everything again. The name defaults to the concept.
 */
export default function NpcGeneratorMenu({ open, onClose, location, rLevel, rLevelReason, onAdd, role, minPower = null }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [result, setResult] = useState<GeneratedProfile | null>(null)
  const [name, setName] = useState('')
  const [job, setJob] = useState<string | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      setResult(generateProfile(uneTables(), { rLevel, minPower }))
      setJob(rollJob(allJobs()))
      setName('')
      dialog.showModal()
    }
    if (!open && dialog.open) dialog.close()
  }, [open, rLevel, minPower])

  const add = () => {
    if (!result) return
    onAdd(npcFromProfile(result.profile, location.id, { name, job }))
  }

  return (
    <dialog
      ref={dialogRef}
      className="shop creator"
      aria-labelledby="npcgen-title"
      onClose={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <header className="shop-header">
        <h2 id="npcgen-title">New NPC</h2>
        <span className="shop-purse">In {location.name}</span>
        <button type="button" className="shop-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </header>

      {result && (
        <div className="shop-panel npcgen">
          {role && <p className={`role-banner ${role.className}`}>{role.label}</p>}
          <p className="npcgen-sentence">{describeProfile(result.profile)}</p>
          <label className="npcgen-name">
            Name
            <input
              value={name}
              placeholder={profileTitle(result.profile)}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          </label>
          <label className="npcgen-name">
            Job
            <JobSelect value={job} onChange={setJob} />
          </label>
          <p className="creator-help">
            R-level {rLevel} ({R_LEVEL_NAMES[rLevel]}): {rLevelReason}. Interpret the words in context, and drop
            any that don't fit.
          </p>
          <ul className="npc-log">
            {result.log.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </div>
      )}

      <footer className="creator-footer">
        <button
          type="button"
          onClick={() => {
            setResult(generateProfile(uneTables(), { rLevel, minPower }))
            setJob(rollJob(allJobs()))
          }}
        >
          Reroll
        </button>
        <button type="button" className="creator-primary" disabled={!result} onClick={add}>
          {role?.addText ?? `Add to ${location.name}`}
        </button>
      </footer>
    </dialog>
  )
}
