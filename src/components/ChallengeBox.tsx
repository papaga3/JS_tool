import { useMemo, useState } from 'react'
import { useAdventure } from '../game/AdventureContext'
import { useHeroActions } from '../game/HeroActionsContext'
import { useNpcs } from '../game/NpcContext'
import {
  bribeCostCp,
  CHALLENGE_INFO,
  CHALLENGE_STEP_NAMES,
  challengePlan,
  CHALLENGE_KINDS,
  challengeText,
  findChallenge,
  FLEE_SAVE_ROLL,
  rollCheckChallenge,
  rollFightLoss,
} from '../rules/challenges'
import { difficultyName, ROLLS } from '../rules/rolls'
import { nameOf, type Plot } from '../rules/plots'
import { formatMoney } from '../rules/money'
import type { ActiveScene } from '../rules/scenes'
import type { Location } from '../rules/location'
import { POWER_LEVEL_LABELS, raisePowerLevel, type RLevel } from '../rules/une'
import { urbanData } from '../data/urbanData'
import ActorDrawMenu from './ActorDrawMenu'
import CombatWindow from './CombatWindow'
import DefyDeathButton from './DefyDeathButton'

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

type Props = {
  scene: ActiveScene
  /** The urban plot (its target can be suggested as an actor). */
  plot: Plot | null
  dc: number
  /** The adventure's threat level (bribe costs scale with it). */
  threat: number
  location: Location
  rLevel: RLevel
  rLevelReason: string
  /** Called with the scene's result, the challenge's log lines, and whether the hero was captured. */
  onResolved: (success: boolean, notes: string[], captured: boolean) => void
}

/**
 * The scene's challenge (rules in src/rules/challenges.ts). A drawn challenge shows what the hero does, its
 * actor (drawn like plot roles: someone in the city or a new NPC) or location, then its current step: a
 * check (the player picks the skill), a fight (reported by hand until combat exists; a loss rolls the
 * DEX save and its consequences), an automatic success, a nested Conflict scene, or a bribe. Scene types
 * without a list let the player pick Check or Fight.
 */
export default function ChallengeBox({ scene, plot, dc: baseDc, threat, location, rLevel, rLevelReason, onResolved }: Props) {
  const {
    chooseChallenge,
    chooseApproach,
    setChallengeActor,
    checkFailedIntoFight,
    advanceChallenge,
    startNestedConflict,
    state: adventureState,
  } = useAdventure()
  // Identifies this scene's fight, so a fight saved mid-way is resumed here and nowhere else.
  const current = adventureState.current
  const fightKey = `${current?.id ?? 'none'}:scene${current?.scenes?.history.length ?? 0}`
  const { npcs, updateNpc } = useNpcs()
  const heroActions = useHeroActions()
  // Grouped for the picker: plain ability checks, skills, then saves.
  const checkGroups = useMemo(() => {
    const rolls = ROLLS.filter((r) => !r.attack)
    return [
      { label: 'Ability checks', rolls: rolls.filter((r) => r.key.endsWith('_check')) },
      { label: 'Skills', rolls: rolls.filter((r) => !r.key.endsWith('_check') && !r.key.endsWith('_save')) },
      { label: 'Saves', rolls: rolls.filter((r) => r.key.endsWith('_save')) },
    ]
  }, [])
  const [rollKey, setRollKey] = useState('investigation_roll')
  const [drawing, setDrawing] = useState(false)
  const [fighting, setFighting] = useState(false)

  const c = scene.challenge
  const def = findChallenge(c.key)
  // Plunder's harder check raises the DC for this challenge.
  const dc = baseDc + c.checkDcBonus
  // "Guide to safety": the plot's target (victim) is offered as the actor.
  const targetSlot = def?.suggestTarget ? plot?.slots.find((sl) => sl.role === 'target' && sl.npcId) : undefined
  const target = targetSlot ? (npcs.find((n) => n.id === targetSlot.npcId) ?? null) : null
  const actor = c.actorId ? (npcs.find((n) => n.id === c.actorId) ?? null) : null
  const locationName = c.location ? nameOf(urbanData().locations, c.location) : null
  // A removed NPC must be replaced before the challenge can go on.
  const missingActor = c.subject === 'actor' && !actor
  const dcText = `DC ${dc}${difficultyName(dc) ? ` (${difficultyName(dc)})` : ''}`
  const modifiers = (key: string) => heroActions.current()?.rollModifiers(key) ?? []

  const actorLabel = def?.actorLabel ?? 'Actor'
  const plan = def ? challengePlan(def, c.d2) : []

  // The whole challenge is won: some challenges change the actor (a favor raises their power).
  const challengeWon = (notes: string[]) => {
    const extra: string[] = []
    if (def?.powerUpOnSuccess && actor) {
      if (actor.profile) {
        const power = raisePowerLevel(actor.profile.power)
        updateNpc(actor.id, { profile: { ...actor.profile, power } })
        extra.push(`${actor.name}'s power rises to ${POWER_LEVEL_LABELS[power]}.`)
      } else {
        extra.push(`${actor.name} has no UNE profile, so there is no power level to raise.`)
      }
    }
    onResolved(true, [...notes, ...extra], false)
  }
  // A step is won: go on to the next one, or win the challenge.
  const stepWon = (notes: string[]) => (c.next.length > 0 ? advanceChallenge(notes) : challengeWon(notes))

  // A failed check: a fight if the challenge says so (infiltrate, tail…), otherwise the challenge is lost.
  const checkFailed = (notes: string[]) =>
    def?.fightOnCheckFail ? checkFailedIntoFight(notes) : onResolved(false, notes, false)
  const rollCheck = () => {
    const { result, log } = rollCheckChallenge(rollKey, dc, modifiers(rollKey))
    if (result.success) stepWon([log])
    else checkFailed([log])
  }
  const fightWon = (summary = 'Fight won (reported by the player).') => stepWon([summary])
  // A lost fight: the DEX save to flee, then left for dead or captured (challenges.ts).
  const fightLost = (summary?: string) => {
    const { outcome, log } = rollFightLoss(dc, modifiers(FLEE_SAVE_ROLL))
    const hpLine = outcome === 'fled' ? null : (heroActions.current()?.applyFightLoss(outcome) ?? null)
    const notes = [...(summary ? [summary] : []), ...log, ...(hpLine ? [hpLine] : [])]
    onResolved(false, notes, outcome === 'captured')
  }
  const bribeCost = bribeCostCp(actor?.profile?.power ?? null, threat)
  const money = heroActions.current()?.moneyCp() ?? 0
  const payBribe = () => {
    if (heroActions.current()?.pay(bribeCost)) onResolved(true, [`Paid a bribe of ${formatMoney(bribeCost)}.`], false)
  }

  return (
    <div className="scene-challenge">
      {def ? (
        <>
          <p>
            <strong>Challenge: {def.name}</strong> ({dcText}). {challengeText(def, c, actor?.name ?? null, locationName)}
          </p>
          {c.d2 !== null && def.d2Text && (
            <p className="plot-note">
              1d2 = {c.d2}: {def.d2Text[c.d2 - 1]}
            </p>
          )}
          {plan.length > 1 && c.step && (
            <p className="plot-note">
              Steps: {plan.map((st) => CHALLENGE_STEP_NAMES[st]).join(' → ')} (now: {CHALLENGE_STEP_NAMES[c.step]}
              {c.next.length ? `, then ${c.next.map((st) => CHALLENGE_STEP_NAMES[st].toLowerCase()).join(', ')}` : ''})
            </p>
          )}
          {c.subject === 'actor' && (
            <div className="scene-buttons">
              <span className="role-badge role-challenge">{actorLabel}</span>
              {actor ? (
                <>
                  <strong>{actor.name}</strong>
                  <button type="button" className="plot-redraw" onClick={() => setDrawing(true)}>
                    change
                  </button>
                </>
              ) : (
                <>
                  {target && (
                    <button type="button" onClick={() => setChallengeActor(target.id, target.name)}>
                      The target: {target.name}
                    </button>
                  )}
                  <button type="button" onClick={() => setDrawing(true)}>
                    {def.newActorOnly ? 'Generate' : target ? 'Someone else' : 'Draw'} the {actorLabel.toLowerCase()}
                  </button>
                </>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="scene-buttons">
          <span>
            <strong>Challenge</strong> ({dcText}):
          </span>
          {CHALLENGE_KINDS.map((kind) => (
            <button
              key={kind}
              type="button"
              className={c.step === kind ? 'scene-chosen' : undefined}
              aria-pressed={c.step === kind}
              title={CHALLENGE_INFO[kind].description}
              onClick={() => chooseChallenge(kind)}
            >
              {CHALLENGE_INFO[kind].name}
            </button>
          ))}
        </div>
      )}

      {missingActor ? (
        <p className="plot-note">
          Draw the {actorLabel.toLowerCase()} first:{' '}
          {def?.newActorOnly ? 'a new NPC.' : `someone in ${location.name} or a new NPC.`}
        </p>
      ) : (
        <>
          {c.step === 'check' && (
            <div className="scene-buttons">
              <select value={rollKey} onChange={(e) => setRollKey(e.target.value)} aria-label="Roll">
                {checkGroups.map((g) => (
                  <optgroup key={g.label} label={g.label}>
                    {g.rolls.map((r) => (
                      <option key={r.key} value={r.key}>
                        {capitalize(r.name)}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <button type="button" onClick={rollCheck}>
                Roll {ROLLS.find((r) => r.key === rollKey)?.dice} vs {dc}
              </button>
              <span className="plot-note">or</span>
              <DefyDeathButton
                what="this check"
                onResult={(r) => (r.success ? stepWon([r.log]) : checkFailed([r.log]))}
              />
            </div>
          )}
          {c.step === 'choice' && (
            <div className="scene-buttons">
              <span>Choose:</span>
              <button type="button" onClick={() => chooseApproach('check')}>
                Check at DC {baseDc + (def?.choiceCheckDcBonus ?? 0)}
              </button>
              <button type="button" onClick={() => chooseApproach('fight')}>
                Fight
              </button>
            </div>
          )}
          {c.step === 'fight' && (
            <>
              {c.fightDifficulty !== null && (
                <p>
                  <strong>Fight difficulty: {c.fightDifficulty}</strong>{' '}
                  <span className="plot-note">(1d8 + T/2{def?.fightDifficultyBonus ? ` + ${def.fightDifficultyBonus}` : ''})</span>
                </p>
              )}
              <p className="plot-note">
                If you lose, you roll a dexterity save vs {dc} to flee; failing it, you are left for dead (HP 1) or
                captured (half HP), 50/50.
              </p>
              <div className="scene-buttons">
                <button type="button" className="scene-final-btn" onClick={() => setFighting(true)}>
                  Start the fight
                </button>
                <span className="plot-note">or report it by hand:</span>
                <button type="button" className="plot-redraw" onClick={() => fightWon()}>
                  won
                </button>
                <button type="button" className="plot-redraw" onClick={() => fightLost()}>
                  lost
                </button>
                <DefyDeathButton
                  what="this fight"
                  onResult={(r) => (r.success ? fightWon(r.log) : fightLost(r.log))}
                />
              </div>
              <CombatWindow
                open={fighting}
                onClose={() => setFighting(false)}
                fightDifficulty={c.fightDifficulty}
                threat={threat}
                fightKey={fightKey}
                onResume={() => setFighting(true)}
                terrain="city"
                onFinish={(outcome, summary) => {
                  setFighting(false)
                  if (outcome === 'won') fightWon(summary)
                  else fightLost(summary)
                }}
              />
            </>
          )}
          {c.step === 'success' && (
            <div className="scene-buttons">
              <button type="button" onClick={() => stepWon(['The challenge succeeds without a roll.'])}>
                Take the Clue
              </button>
            </div>
          )}
          {c.step === 'conflict' && (
            <div className="scene-buttons">
              <button type="button" onClick={startNestedConflict}>
                Start the Conflict scene
              </button>
            </div>
          )}
          {c.step === 'bribe' && (
            <div className="scene-buttons">
              <span title="Power rank (much weaker 1 … much stronger 5) × threat × 10 gp">
                Cost: <strong>{formatMoney(bribeCost)}</strong> (you have {formatMoney(money) || '0 gp'})
              </span>
              <button type="button" disabled={money < bribeCost} onClick={payBribe}>
                Pay
              </button>
              <button
                type="button"
                onClick={() =>
                  onResolved(false, [`Did not pay the bribe of ${formatMoney(bribeCost)}.`], false)
                }
              >
                {money < bribeCost ? "Can't pay" : 'Refuse'}
              </button>
            </div>
          )}
        </>
      )}

      <ActorDrawMenu
        open={drawing}
        onClose={() => setDrawing(false)}
        role={{
          label: actorLabel,
          className: 'role-challenge',
          note: [def?.actorNote, def ? challengeText(def, c, null, locationName) : null].filter(Boolean).join(' '),
          preferKnown: def?.preferKnownActor,
          newOnly: def?.newActorOnly,
        }}
        location={location}
        rLevel={rLevel}
        rLevelReason={rLevelReason}
        onPick={(npcId, name) => {
          setChallengeActor(npcId, name)
          setDrawing(false)
        }}
      />
    </div>
  )
}
