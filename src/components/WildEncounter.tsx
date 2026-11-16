import { useState } from 'react'
import CombatWindow from './CombatWindow'
import { useHeroActions } from '../game/HeroActionsContext'
import { eventDifficulty } from '../rules/events'
import {
  APPROACH_MAX_FT,
  approachRound,
  startApproach,
  wildernessTreasure,
  type ApproachState,
  type EncounterGroup,
} from '../rules/wildEncounter'

export type WildEncounterData = {
  id: string
  group: EncounterGroup
  distanceFt: number
  distanceLog: string
  ambush: boolean
  /** The hex's terrain (battle map and monsters). */
  terrain: string
}

/**
 * A wilderness encounter (DESIGN_NOTES "Wilderness encounter distance", "Approach phase"): who is there and how
 * far; beyond 120' the approach phase (close in / hold and shoot / slip away), then the battle map. After a
 * win: the fixed hoard, or 1d8 = 1 for their listed treasure.
 */
export default function WildEncounter({
  data,
  threat,
  onDone,
}: {
  data: WildEncounterData
  threat: number
  onDone: (lines: string[], outcome: 'won' | 'lost' | 'escaped') => void
}) {
  const heroActions = useHeroActions()
  const [approach, setApproach] = useState<ApproachState>(() => startApproach(data.group.monsters, data.distanceFt))
  const [fighting, setFighting] = useState(false)
  const [mounted, setMounted] = useState(false)
  const names = `${approach.monsters.length} × ${data.group.monster.name}`
  const ranged = heroActions
    .current()
    ?.combatProfile()
    .attacks.filter((a) => a.rangeFt > 0)
    .sort((a, b) => b.rangeFt - a.rangeFt)[0]

  const choose = (kind: 'close' | 'shoot' | 'slip') => {
    const a = heroActions.current()
    if (!a) return
    const next = approachRound(
      approach,
      kind === 'close'
        ? { kind: 'close' }
        : kind === 'slip'
          ? { kind: 'slip', stealthMods: a.rollModifiers('stealth_roll'), dc: eventDifficulty(threat) }
          : { kind: 'shoot', attack: ranged! },
    )
    setApproach(next)
    if (next.outcome === 'escaped') onDone([...next.log], 'escaped')
    if (next.outcome === 'won') finishWon(next.log)
  }

  const finishWon = (lines: string[]) => {
    const t = wildernessTreasure(data.group)
    // The treasure is rolled now (rules/treasure.ts) and goes on the sheet.
    const loot = t.code ? (heroActions.current()?.gainTreasure(t.code) ?? []) : []
    onDone([...lines, 'You win the fight.', t.log, ...loot], 'won')
  }

  const intro = [
    `${data.ambush ? 'Ambush! ' : ''}${names}.`,
    ...data.group.log,
    data.distanceLog,
    ...(data.group.hoard ? [`They guard a hoard (${data.group.hoard}).`] : []),
  ]

  return (
    <section className="wild-incident">
      <h4>Encounter</h4>
      <ul className="journey-log">
        {[...intro, ...approach.log].map((l, n) => (
          <li key={n}>{l}</li>
        ))}
      </ul>
      {approach.outcome === 'approach' && (
        <div>
          <p>
            {approach.distanceFt}' away (the battle map opens at {APPROACH_MAX_FT}').
          </p>
          <button type="button" onClick={() => choose('close')}>
            Close in
          </button>
          <button
            type="button"
            disabled={!ranged || ranged.rangeFt < approach.distanceFt}
            title={ranged ? `${ranged.name}: range ${ranged.rangeFt}'` : 'No ranged weapon'}
            onClick={() => choose('shoot')}
          >
            Hold and shoot{ranged ? ` (${ranged.name})` : ''}
          </button>
          <button type="button" onClick={() => choose('slip')}>
            Slip away (stealth vs {eventDifficulty(threat)})
          </button>
        </div>
      )}
      {approach.outcome === 'fight' && (
        <button
          type="button"
          onClick={() => {
            setMounted(true)
            setFighting(true)
          }}
        >
          Fight ({approach.distanceFt}')
        </button>
      )}
      {mounted && (
        <CombatWindow
          open={fighting}
          onClose={() => setFighting(false)}
          fightKey={`wild-${data.id}`}
          onResume={() => setFighting(true)}
          terrain={data.terrain}
          presetGroups={[{ label: data.group.monster.name, monsters: approach.monsters, log: [] }]}
          startFeet={approach.distanceFt}
          presetSurprise={data.ambush && approach.round === 0 ? 'enemies' : 'none'}
          threat={threat}
          onFinish={(outcome, summary) => {
            setFighting(false)
            if (outcome === 'won') finishWon([summary])
            else onDone([summary, 'You were defeated.'], 'lost')
          }}
        />
      )}
    </section>
  )
}
