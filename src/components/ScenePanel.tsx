import { useState } from 'react'
import { useAdventure } from '../game/AdventureContext'
import { useHeroActions } from '../game/HeroActionsContext'
import {
  OPPONENT_PROGRESS_DIE,
  progressScenes,
  restProblem,
  SCENE_INFO,
  SCENE_TYPES,
  sceneName,
  sceneStartProblem,
  mustPlayFinal,
  mustPlayShowdown,
  victoryGrade,
  VICTORY_GRADE_INFO,
  VICTORY_POINTS_GOAL,
  type SceneState,
} from '../rules/scenes'
import type { Plot } from '../rules/plots'
import type { Location } from '../rules/location'
import type { RLevel } from '../rules/une'
import ChallengeBox from './ChallengeBox'

/** One side's Victory Points as a 10-segment meter plus the number. */
function VpMeter({ label, value, side }: { label: string; value: number; side: 'hero' | 'opponent' }) {
  return (
    <div className={`vp-meter vp-${side}`}>
      <span className="vp-label">{label}</span>
      <span
        className="vp-track"
        role="meter"
        aria-label={`${label} Victory Points`}
        aria-valuemin={0}
        aria-valuemax={VICTORY_POINTS_GOAL}
        aria-valuenow={Math.min(value, VICTORY_POINTS_GOAL)}
      >
        {Array.from({ length: VICTORY_POINTS_GOAL }, (_, i) => (
          <span key={i} className={i < value ? 'vp-seg vp-seg-on' : 'vp-seg'} />
        ))}
      </span>
      <span className="vp-value">
        {value}/{VICTORY_POINTS_GOAL}
      </span>
    </div>
  )
}

type Props = {
  scenes: SceneState
  plot: Plot | null
  /** Challenge DC (9 + T/2, challenges.ts). */
  dc: number
  threat: number
  location: Location
  rLevel: RLevel
  rLevelReason: string
}

/**
 * The urban adventure's scenes (rules in src/rules/scenes.ts and challenges.ts): the Victory Point race
 * (hero and opponent meters), Clues, starting a scene, its challenge, resting between scenes, and the log.
 */
export default function ScenePanel({ scenes, plot, dc, threat, location, rLevel, rLevelReason }: Props) {
  const { startScene, cancelScene, resolveScene, restBetweenScenes } = useAdventure()
  const heroActions = useHeroActions()
  const [note, setNote] = useState<string | null>(null)
  const opponent = plot?.key === 'disaster' ? 'The disaster' : 'Antagonist'
  const { active, outcome, captured } = scenes
  const final = mustPlayFinal(scenes)
  const showdown = mustPlayShowdown(scenes)
  const grade = victoryGrade(scenes)
  const restBlocked = restProblem(scenes)
  const forcedAction = captured || final

  const rest = () => {
    if (!window.confirm(`Rest until tomorrow? You recover HP and spells, but the ${opponent.toLowerCase()} gains 1 VP.`))
      return
    restBetweenScenes()
    setNote(heroActions.current()?.rest() ?? 'Rested (the character sheet is not available to restore HP and spells).')
  }
  const resolved = (success: boolean, notes: string[], wasCaptured: boolean) => {
    resolveScene(success, { notes, captured: wasCaptured })
    setNote(notes.join(' '))
  }

  return (
    <section className="plot-panel scene-panel" aria-label="Scenes">
      <header>
        <span className="plot-kicker">Scenes</span>
        <h2>Victory Points</h2>
      </header>
      <VpMeter label="Hero" value={scenes.heroVp} side="hero" />
      <VpMeter label={opponent} value={scenes.opponentVp} side="opponent" />
      <p className="scene-stats">
        <span>
          <strong>Clues:</strong> {scenes.clues}
        </span>
        <span
          title={`After each Investigation or Action scene, 1d${OPPONENT_PROGRESS_DIE} ≤ this number gives the opponent 1 VP`}
        >
          <strong>Investigation/Action scenes:</strong> {progressScenes(scenes)}
        </span>
        {scenes.rests > 0 && (
          <span>
            <strong>Rests:</strong> {scenes.rests}
          </span>
        )}
        <span title="Challenge DC = 9 + threat/2, rounded down">
          <strong>Challenge DC:</strong> {dc}
        </span>
      </p>

      {captured && !outcome && (
        <p className="scene-outcome scene-lost">
          <strong>Captured!</strong> The next scene must be an Action scene to escape (no Clue needed).
        </p>
      )}

      {outcome && grade && (
        <div className={`scene-outcome ${outcome === 'won' ? 'scene-won' : 'scene-lost'}`}>
          <p>
            <strong>{VICTORY_GRADE_INFO[grade].name}</strong> (VP {scenes.heroVp} − {scenes.opponentVp} ={' '}
            {scenes.heroVp - scenes.opponentVp}). {VICTORY_GRADE_INFO[grade].description}
          </p>
          <p className="plot-note">
            The DM decides what this result means for the story.{' '}
            {outcome === 'won'
              ? 'Press Complete on the Adventure line to collect your XP.'
              : 'End the adventure with End (lost) on the Adventure line.'}
          </p>
        </div>
      )}

      {!outcome && active && (
        <div className={`scene-active${active.final ? ' scene-final' : ''}`}>
          <p>
            <strong>{sceneName(active)} scene</strong> in progress.{' '}
            {active.showdown
              ? 'Both sides have 10 VP: win and you win the adventure, lose and the opponent wins.'
              : active.final
                ? 'Win it to win the adventure.'
                : active.escape
                  ? `Win it to escape. ${SCENE_INFO[active.type].description}`
                  : SCENE_INFO[active.type].description}
          </p>
          {scenes.suspended && (
            <p className="plot-note">
              The {sceneName(scenes.suspended)} scene waits on this one: its result decides that scene too.
            </p>
          )}
          <ChallengeBox
            key={active.type + (scenes.suspended ? '-nested' : '')}
            scene={active}
            plot={plot}
            dc={dc}
            threat={threat}
            location={location}
            rLevel={rLevel}
            rLevelReason={rLevelReason}
            onResolved={resolved}
          />
          {!scenes.suspended && (
            <div className="scene-buttons">
              <button type="button" className="plot-redraw" onClick={cancelScene} title="Started by mistake">
                call off the scene
              </button>
            </div>
          )}
        </div>
      )}

      {!outcome && !active && (
        <div className="scene-buttons">
          {forcedAction ? (
            <button type="button" className="scene-final-btn" onClick={() => startScene('action')}>
              Start the {sceneName({ type: 'action', final, showdown, escape: captured })} scene
            </button>
          ) : (
            SCENE_TYPES.map((type) => {
              const problem = sceneStartProblem(scenes, type)
              return (
                <button
                  key={type}
                  type="button"
                  disabled={problem !== null}
                  title={problem ?? SCENE_INFO[type].description}
                  onClick={() => startScene(type)}
                >
                  {SCENE_INFO[type].name}
                </button>
              )
            })
          )}
          <button
            type="button"
            className="scene-rest"
            disabled={restBlocked !== null}
            title={restBlocked ?? `End the day: restore HP and spell slots. The ${opponent.toLowerCase()} gains 1 VP.`}
            onClick={rest}
          >
            Rest
          </button>
        </div>
      )}
      {note && <p className="plot-note">{note}</p>}

      {scenes.log.length > 0 && (
        <details className="plot-log">
          <summary>Scene log</summary>
          <ul>
            {scenes.log.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
