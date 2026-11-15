import { useEffect, useMemo, useRef, useState } from 'react'
import { useNpcs } from '../game/NpcContext'
import { npcsAt, type Npc } from '../rules/npc'
import { RELATIONSHIPS, POWER_LEVEL_LABELS, profileTitle, type PowerLevel, type RLevel } from '../rules/une'
import type { Location } from '../rules/location'
import { allJobs } from '../data/npcData'
import { jobName } from '../rules/jobs'
import NpcGeneratorMenu from './NpcGeneratorMenu'
import './CharacterCreator.css'

/** The role being drawn (a plot slot, a challenge's actor…). */
export type DrawRole = {
  /** Shown prominently, e.g. "Antagonist", "Actor". */
  label: string
  /** CSS class for the role's color (plotRoles.ts). */
  className: string
  note?: string | null
  /** A new random NPC is at least this strong. */
  minPower?: PowerLevel | null
  /** Recommend NPCs the hero already knows. */
  preferKnown?: boolean
  /** Only a new NPC will do (e.g. an outsider). */
  newOnly?: boolean
}

type Props = {
  open: boolean
  onClose: () => void
  role: DrawRole | null
  /** NPCs that can't be picked (e.g. already in another plot role). */
  excludeIds?: readonly string[]
  location: Location
  rLevel: RLevel
  rLevelReason: string
  /** The chosen NPC (an existing one, or a new one already added to the city). */
  onPick: (npcId: string, name: string) => void
}

/**
 * Drawing an actor for a plot role or a scene challenge (user rule): pick one of the NPCs in this city, or generate a new random one.
 * The role (antagonist, victim, person to save…) is shown prominently. NPCs are listed by their
 * relationship to the hero, closest first (plot 3 recommends them).
 */
export default function ActorDrawMenu({
  open,
  onClose,
  role,
  excludeIds = [],
  location,
  rLevel,
  rLevelReason,
  onPick,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const { npcs, addNpcs } = useNpcs()
  const [generating, setGenerating] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      setGenerating(false)
      dialog.showModal()
    }
    if (!open && dialog.open) dialog.close()
  }, [open])

  const excludeKey = excludeIds.join(',')
  const taken = useMemo(() => new Set(excludeKey.split(',')), [excludeKey])
  const candidates = useMemo(
    () =>
      npcsAt(npcs, location.id)
        .filter((n) => !taken.has(n.id))
        .sort((a, b) => RELATIONSHIPS.indexOf(a.relationship) - RELATIONSHIPS.indexOf(b.relationship)),
    [npcs, location.id, taken],
  )
  const roleText = role?.label ?? ''
  const describe = (n: Npc) =>
    [jobName(allJobs(), n.job), n.profile ? profileTitle(n.profile).toLowerCase() : null, `${n.relationship} toward you`]
      .filter(Boolean)
      .join(' · ')

  return (
    <dialog
      ref={dialogRef}
      className="shop creator"
      aria-labelledby="actor-draw-title"
      onClose={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <header className="shop-header">
        <h2 id="actor-draw-title">Who is the {roleText.toLowerCase()}?</h2>
        <span className="shop-purse">In {location.name}</span>
        <button type="button" className="shop-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </header>

      {role && (
        <div className="shop-panel npcgen">
          <p className={`role-banner ${role.className}`}>{roleText}</p>
          {role.note && <p className="creator-help">{role.note}</p>}
          {role.minPower && (
            <p className="creator-help">A new NPC will be at least {POWER_LEVEL_LABELS[role.minPower]}.</p>
          )}

          {!role.newOnly && <h3>Someone in {location.name}</h3>}
          {role.newOnly ? null : candidates.length === 0 ? (
            <p className="npc-empty">No one else here yet.</p>
          ) : (
            <>
              {role.preferKnown && <p className="creator-help">Recommended: someone you already know (closest first).</p>}
              <ul className="actor-candidates">
                {candidates.map((n) => (
                  <li key={n.id}>
                    <button type="button" onClick={() => onPick(n.id, n.name)}>
                      <strong>{n.name}</strong>
                      <span>{describe(n)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          <h3>Someone new</h3>
          <button type="button" className="creator-primary actor-new" onClick={() => setGenerating(true)}>
            Generate a new NPC…
          </button>
        </div>
      )}

      {role && (
        <NpcGeneratorMenu
          open={open && generating}
          onClose={() => setGenerating(false)}
          location={location}
          rLevel={rLevel}
          rLevelReason={rLevelReason}
          minPower={role.minPower ?? null}
          role={{ label: roleText, className: role.className, addText: `Make them the ${roleText.toLowerCase()}` }}
          onAdd={(npc) => {
            addNpcs([npc])
            setGenerating(false)
            onPick(npc.id, npc.name)
          }}
        />
      )}
    </dialog>
  )
}
