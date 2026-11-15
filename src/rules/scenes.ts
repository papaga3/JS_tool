import { rollDie, defaultRng, type Rng } from './dice'
import {
  CHALLENGE_INFO,
  CHALLENGE_STEP_NAMES,
  drawChallenge,
  escapeChallenge,
  findChallenge,
  isChallengeKind,
  manualChallenge,
  rollFightDifficulty,
  type ChallengeKind,
  type SceneChallenge,
} from './challenges'
import type { UrbanEntry } from './plots'

/**
 * Urban adventure scenes (user rules, 2026-11-14; see CLAUDE.md "Urban adventure scenes").
 * The hero and the opponent race to **10 Victory Points**. Each scene is one of three types and is won or
 * lost (its challenge comes later; for now the player reports the result):
 * - any win: hero +1 VP; any loss: opponent +1 VP.
 * - Investigation win: also +1 Clue. Conflict win: also opponent −1 VP. Action (needs a Clue) win: also
 *   hero +1 VP (2 in all).
 * - After every Investigation or Action scene, roll 1d10: ≤ the number of Investigation + Action scenes
 *   taken so far in this adventure (this one included) → opponent +1 VP.
 * - Opponent at 10 → the opponent wins. Hero at 10 → the next scene is the **final Action scene**; winning
 *   it wins the adventure, losing it follows the normal loss rules (and the hero must try again).
 * - **Both at 10 → a showdown Action scene**: win → the hero wins, loss → the opponent wins (no VP change).
 * - Every scene has a challenge (challenges.ts). A lost fight may leave the hero **captured**: the next scene
 *   must then be an **escape Action scene** (no Clue, normal Action VP rules); losing it keeps them captured.
 * - Between scenes the hero may rest (end the day, restore HP and spell slots): opponent +1 VP.
 * - VP never go above 10. Once decided, hero VP − opponent VP grades the result (`victoryGrade`); the DM
 *   decides what it means.
 */

export const SCENE_TYPES = ['investigation', 'conflict', 'action'] as const
export type SceneType = (typeof SCENE_TYPES)[number]
export const isSceneType = (v: unknown): v is SceneType => (SCENE_TYPES as readonly unknown[]).includes(v)

export const SCENE_INFO: Record<SceneType, { name: string; description: string }> = {
  investigation: { name: 'Investigation', description: 'Look for leads. Win: +1 VP and a Clue.' },
  conflict: { name: 'Conflict', description: "Strike at the opponent's people or plans. Win: +1 VP and the opponent loses 1 VP." },
  action: { name: 'Action', description: 'Act on what you know (needs a Clue). Win: +2 VP.' },
}

/** Victory Points that win the race. */
export const VICTORY_POINTS_GOAL = 10
/** Clues an Action scene needs to start, spent when it starts (user, 2026-11-14). Final scenes need none. */
export const ACTION_SCENE_CLUE_COST = 1
/** The die rolled after Investigation and Action scenes. */
export const OPPONENT_PROGRESS_DIE = 10

export type ActiveScene = {
  type: SceneType
  /** The hero reached 10 VP: winning this Action scene wins the adventure. */
  final: boolean
  /** Both sides reached 10 VP: this Action scene decides the winner either way. */
  showdown: boolean
  /** The hero is captured: winning this Action scene frees them (it needs no Clue). */
  escape: boolean
  /** The scene's challenge (challenges.ts): drawn from the type's list, or picked by the player. */
  challenge: SceneChallenge
}

export type SceneRecord = {
  type: SceneType
  final: boolean
  showdown: boolean
  escape: boolean
  /** The challenge's key, or "check"/"fight" for a challenge the player picked. */
  challenge: string | null
  success: boolean
}

export type SceneOutcome = 'won' | 'lost'

export type SceneState = {
  heroVp: number
  opponentVp: number
  clues: number
  /** The scene being played, if any. */
  active: ActiveScene | null
  /** Every finished scene, in order. */
  history: SceneRecord[]
  /** How many times the hero rested during this adventure. */
  rests: number
  /** Set once the race is decided. */
  outcome: SceneOutcome | null
  /** Captured after a lost fight: the next scene must be an escape Action scene. */
  captured: boolean
  /** A scene waiting for the nested Conflict scene (`active`) to end (the Bribe challenge). */
  suspended: ActiveScene | null
  log: string[]
}

export const emptyScenes = (): SceneState => ({
  heroVp: 0,
  opponentVp: 0,
  clues: 0,
  active: null,
  history: [],
  rests: 0,
  outcome: null,
  captured: false,
  suspended: null,
  log: [],
})

/** Investigation and Action scenes taken so far (they drive the opponent's progress roll). */
export const progressScenes = (s: SceneState): number =>
  s.history.filter((r) => r.type !== 'conflict').length

/** The hero has 10 VP: the only scene left is the final Action scene. */
export const mustPlayFinal = (s: SceneState): boolean => s.outcome === null && s.heroVp >= VICTORY_POINTS_GOAL

/** Both sides have 10 VP: the next scene is the showdown that decides the winner. */
export const mustPlayShowdown = (s: SceneState): boolean =>
  mustPlayFinal(s) && s.opponentVp >= VICTORY_POINTS_GOAL

export const sceneName = (scene: Pick<ActiveScene, 'type' | 'final' | 'showdown' | 'escape'>): string =>
  `${scene.showdown ? 'Showdown ' : scene.final ? 'Final ' : ''}${scene.escape ? 'Escape ' : ''}${SCENE_INFO[scene.type].name}`

// ---------------------------------------------------------------- the result (user, 2026-11-14)

export type VictoryGrade =
  | 'total_victory'
  | 'partial_victory'
  | 'pyrrhic_victory'
  | 'pyrrhic_loss'
  | 'partial_loss'
  | 'total_loss'

export const VICTORY_GRADE_INFO: Record<VictoryGrade, { name: string; description: string }> = {
  total_victory: { name: 'Total victory', description: 'You won by 5 VP or more.' },
  partial_victory: { name: 'Partial victory', description: 'You won by 1 to 4 VP.' },
  pyrrhic_victory: { name: 'Pyrrhic victory', description: 'Tied on VP: you won the showdown, at a cost.' },
  pyrrhic_loss: {
    name: 'Pyrrhic victory for the opponent',
    description: 'Tied on VP: the opponent won the showdown, at a cost.',
  },
  partial_loss: { name: 'Partial loss', description: 'You lost by 1 to 4 VP.' },
  total_loss: { name: 'Total loss', description: 'You lost by 5 VP or more.' },
}

/**
 * Once the race is decided: hero VP − opponent VP. ≥ 5 total victory, 1–4 partial victory, 0 Pyrrhic
 * victory for whoever won the showdown, −1 to −4 partial loss, ≤ −5 total loss. Null while undecided.
 */
export function victoryGrade(s: SceneState): VictoryGrade | null {
  if (!s.outcome) return null
  const margin = s.heroVp - s.opponentVp
  if (margin >= 5) return 'total_victory'
  if (margin >= 1) return 'partial_victory'
  if (margin === 0) return s.outcome === 'won' ? 'pyrrhic_victory' : 'pyrrhic_loss'
  if (margin >= -4) return 'partial_loss'
  return 'total_loss'
}

// ---------------------------------------------------------------- playing scenes

/** Why a scene of this type can't start now, or null if it can. */
export function sceneStartProblem(s: SceneState, type: SceneType): string | null {
  if (s.outcome) return 'The adventure is decided.'
  if (s.active) return 'Finish the current scene first.'
  if (s.captured) return type === 'action' ? null : 'You are captured: escape with an Action scene first.'
  if (mustPlayShowdown(s))
    return type === 'action' ? null : 'Both sides have 10 VP: only the showdown Action scene is left.'
  if (mustPlayFinal(s)) return type === 'action' ? null : 'You have 10 VP: only the final Action scene is left.'
  if (type === 'action' && s.clues < ACTION_SCENE_CLUE_COST) return 'An Action scene needs a Clue (win an Investigation).'
  return null
}

/** What drawing a scene's challenge needs: the urban locations and the dice. */
export type ChallengeDraw = { locations: readonly UrbanEntry[]; rng?: Rng }

/** The scene's challenge: drawn from its type's list, or one the player picks (no list, or no `draw`). */
function newChallenge(type: SceneType, draw?: ChallengeDraw): { challenge: SceneChallenge; log: string[] } {
  const drawn = draw ? drawChallenge(type, draw.locations, draw.rng) : null
  return drawn ? { challenge: drawn.challenge, log: [drawn.log] } : { challenge: manualChallenge(), log: [] }
}

/**
 * Starts a scene and draws its challenge (`draw`; without it the player picks Check or Fight). An Action
 * scene spends its Clue now (final, showdown and escape scenes need none). No-op if it can't start.
 */
export function startScene(s: SceneState, type: SceneType, draw?: ChallengeDraw): SceneState {
  if (sceneStartProblem(s, type)) return s
  const final = mustPlayFinal(s)
  const escape = s.captured
  // The escape scene has its own fixed challenge (a check at DC +2 or a fight), not a drawn one.
  const { challenge, log } = escape ? { challenge: escapeChallenge(), log: [] } : newChallenge(type, draw)
  const active: ActiveScene = { type, final, showdown: mustPlayShowdown(s), escape, challenge }
  const clues = type === 'action' && !final && !escape ? s.clues - ACTION_SCENE_CLUE_COST : s.clues
  const spent = clues !== s.clues ? ` (spent ${ACTION_SCENE_CLUE_COST} Clue)` : ''
  return { ...s, clues, active, log: [...s.log, `${sceneName(active)} scene begins${spent}`, ...log] }
}

/** Calls off the scene before it is resolved (e.g. started by mistake): an Action scene's Clue is refunded. */
export function cancelScene(s: SceneState): SceneState {
  if (!s.active || s.suspended) return s // a nested Conflict scene must be played
  const refund = s.active.type === 'action' && !s.active.final && !s.active.escape ? ACTION_SCENE_CLUE_COST : 0
  return {
    ...s,
    clues: s.clues + refund,
    active: null,
    log: [...s.log, `${SCENE_INFO[s.active.type].name} scene called off${refund ? ' (Clue returned)' : ''}`],
  }
}

const withChallenge = (s: SceneState, change: Partial<SceneChallenge>, log: readonly string[] = []): SceneState =>
  s.active
    ? { ...s, active: { ...s.active, challenge: { ...s.active.challenge, ...change } }, log: [...s.log, ...log] }
    : s

/** A challenge the player picks (no list for this scene type): Check or Fight, changeable until resolved. */
export function chooseChallenge(s: SceneState, kind: ChallengeKind): SceneState {
  const c = s.active?.challenge
  if (!c || c.key !== null || c.step === kind) return s
  return withChallenge(s, { step: kind })
}

/** Sets the challenge's actor (an NPC in the city or a new one). */
export function setChallengeActor(s: SceneState, npcId: string, name: string): SceneState {
  const c = s.active?.challenge
  if (!c || c.subject !== 'actor' || c.actorId === npcId) return s
  return withChallenge(s, { actorId: npcId }, [`Actor: ${name}`])
}

/** A `choice` step (Plunder): the player takes the harder check or the fight. */
export function chooseApproach(s: SceneState, kind: ChallengeKind): SceneState {
  const c = s.active?.challenge
  if (!c || c.step !== 'choice') return s
  const bonus = kind === 'check' ? (findChallenge(c.key)?.choiceCheckDcBonus ?? 0) : 0
  return withChallenge(s, { step: kind, checkDcBonus: bonus }, [
    `You choose ${kind === 'check' ? `the check${bonus ? ` (DC +${bonus})` : ''}` : 'to fight'}.`,
  ])
}

/**
 * When a fight comes up and the challenge has no fight difficulty yet, rolls it (1d8 + ⌊T/2⌋ + the
 * challenge's bonus). Called after every scene change (adventure.ts `updateScenes`).
 */
export function ensureFightDifficulty(s: SceneState, threat: number, rng: Rng = defaultRng): SceneState {
  const c = s.active?.challenge
  if (!c || c.step !== 'fight' || c.fightDifficulty !== null) return s
  const { total, log } = rollFightDifficulty(threat, findChallenge(c.key)?.fightDifficultyBonus ?? 0, rng)
  return withChallenge(s, { fightDifficulty: total }, [log])
}

/** The current step was won and more remain (e.g. the check after a fight): go on to the next one. */
export function advanceChallenge(s: SceneState, notes: readonly string[]): SceneState {
  const c = s.active?.challenge
  if (!c || c.next.length === 0) return s
  const [step, ...next] = c.next
  return withChallenge(s, { step, next }, [...notes, `Next: ${CHALLENGE_STEP_NAMES[step]}`])
}

/** A failed check in a challenge where that means a fight (infiltrate, tail): the fight decides. */
export function checkFailedIntoFight(s: SceneState, notes: readonly string[]): SceneState {
  const c = s.active?.challenge
  if (!c || c.step !== 'check' || !findChallenge(c.key)?.fightOnCheckFail) return s
  return withChallenge(s, { step: 'fight' }, [...notes, 'The check failed: now you must fight.'])
}

/** Bribe gone wrong: the scene waits while a Conflict scene is played; its result decides this challenge. */
export function startNestedConflict(s: SceneState, draw?: ChallengeDraw): SceneState {
  if (!s.active || s.suspended || s.active.challenge.step !== 'conflict' || s.outcome) return s
  const { challenge, log } = newChallenge('conflict', draw)
  const active: ActiveScene = { type: 'conflict', final: false, showdown: false, escape: false, challenge }
  return {
    ...s,
    suspended: s.active,
    active,
    log: [...s.log, `Conflict scene begins (the ${sceneName(s.active)} scene waits on it)`, ...log],
  }
}

/** The challenge's name for logs and history. */
const challengeLabel = (c: SceneChallenge): string | null =>
  findChallenge(c.key)?.name ?? (isChallengeKind(c.step) ? CHALLENGE_INFO[c.step].name : null)

const clampVp = (n: number) => Math.max(0, n)

const capVp = (n: number) => Math.min(VICTORY_POINTS_GOAL, n)

/** Ends the race and logs the graded result. */
function finish(s: SceneState, outcome: SceneOutcome, line: string): SceneState {
  const decided: SceneState = { ...s, outcome, active: null }
  const grade = victoryGrade(decided)!
  const margin = s.heroVp - s.opponentVp
  return {
    ...decided,
    log: [...s.log, line, `Result: ${VICTORY_GRADE_INFO[grade].name} (VP ${s.heroVp} − ${s.opponentVp} = ${margin}).`],
  }
}

/** Caps VP at 10 and settles the race: the opponent at 10 wins, unless the hero is at 10 too (showdown). */
function decide(s: SceneState, before: SceneState): SceneState {
  const next = { ...s, heroVp: capVp(s.heroVp), opponentVp: capVp(s.opponentVp) }
  if (next.outcome || next.opponentVp < VICTORY_POINTS_GOAL) return next
  if (next.heroVp >= VICTORY_POINTS_GOAL) {
    if (mustPlayShowdown(before)) return next
    return {
      ...next,
      log: [...next.log, `Both sides have ${VICTORY_POINTS_GOAL} VP: a showdown Action scene decides the winner.`],
    }
  }
  return finish(next, 'lost', `The opponent reaches ${VICTORY_POINTS_GOAL} VP and wins.`)
}

export type SceneResolution = {
  /** Lines logged before the result (the challenge's rolls). */
  notes?: readonly string[]
  /** A lost fight left the hero captured. */
  captured?: boolean
}

/**
 * Ends the current scene as a win or a loss and applies the VP and Clue changes, then (after an
 * Investigation or Action scene) the opponent's progress roll. Winning an escape scene frees the hero;
 * `extra.captured` captures them. No-op without an active scene.
 */
export function resolveScene(
  s: SceneState,
  success: boolean,
  rng: Rng = defaultRng,
  extra: SceneResolution = {},
): SceneState {
  const scene = s.active
  if (!scene || s.outcome) return s
  const name = sceneName(scene)
  const { type, final, showdown, escape, challenge } = scene
  const label = challengeLabel(challenge)
  const record: SceneRecord = { type, final, showdown, escape, challenge: challenge.key ?? challenge.step, success }
  let { heroVp, opponentVp, clues } = s
  const changes: string[] = []
  const captured = extra.captured ? true : escape && success ? false : s.captured
  const notes = [...(label && challenge.key === null ? [`Challenge: ${label}`] : []), ...(extra.notes ?? [])]
  const captureLine =
    captured && !s.captured
      ? ['The hero is captured: the next scene must be an Action scene to escape.']
      : !captured && s.captured
        ? ['The hero escapes captivity.']
        : []

  // The showdown decides the winner either way, and so does winning the final scene. Neither changes VP.
  if (scene.showdown || (success && scene.final)) {
    const decided = { ...s, captured, history: [...s.history, record], log: [...s.log, ...notes] }
    return success
      ? finish(decided, 'won', `${name} scene won: the hero wins the adventure!`)
      : finish(decided, 'lost', `${name} scene lost: the opponent wins.`)
  }
  if (success) {
    heroVp += 1
    changes.push('hero +1 VP')
    if (scene.type === 'investigation') {
      clues += 1
      changes.push('+1 Clue')
    } else if (scene.type === 'conflict') {
      if (opponentVp > 0) changes.push('opponent −1 VP')
      opponentVp = clampVp(opponentVp - 1)
    } else {
      heroVp += 1
      changes.push('hero +1 bonus VP')
    }
  } else {
    opponentVp += 1
    changes.push('opponent +1 VP')
  }
  const delay = findChallenge(challenge.key)?.delayVp ?? 0
  if (delay) {
    opponentVp += delay
    changes.push(`opponent +${delay} VP (delay)`)
  }
  const log = [...s.log, ...notes, `${name} scene ${success ? 'won' : 'lost'}: ${changes.join(', ')}`, ...captureLine]
  const history = [...s.history, record]

  if (scene.type !== 'conflict') {
    const taken = progressScenes({ ...s, history })
    const roll = rollDie(OPPONENT_PROGRESS_DIE, rng)
    const gains = roll <= taken
    if (gains) opponentVp += 1
    log.push(
      `Opponent progress: 1d${OPPONENT_PROGRESS_DIE} = ${roll} vs ${taken} Investigation/Action scene${taken === 1 ? '' : 's'}` +
        (gains ? ': opponent +1 VP' : ': no gain'),
    )
  }
  if (heroVp >= VICTORY_POINTS_GOAL && s.heroVp < VICTORY_POINTS_GOAL && opponentVp < VICTORY_POINTS_GOAL)
    log.push(`The hero reaches ${VICTORY_POINTS_GOAL} VP: the final Action scene must be played next.`)

  const next = decide({ ...s, heroVp, opponentVp, clues, captured, active: null, history, log }, s)
  // A nested Conflict scene (Bribe) just ended: its result is the waiting scene's result.
  if (s.suspended && !next.outcome) {
    const resumed = { ...next, active: s.suspended, suspended: null }
    return resolveScene(resumed, success, rng, { notes: [`The Conflict scene was ${success ? 'won' : 'lost'}.`] })
  }
  return { ...next, suspended: next.outcome ? null : next.suspended }
}

/** Why the hero can't rest now, or null. */
export function restProblem(s: SceneState): string | null {
  if (s.outcome) return 'The adventure is decided.'
  if (s.active) return 'Finish the current scene first.'
  if (s.captured) return 'You are captured: escape first.'
  if (mustPlayShowdown(s)) return 'The showdown must be played now.'
  return null
}

/** The hero rests between scenes (ends the day): the opponent gains 1 VP. HP and spells are the sheet's job. */
export function restBetweenScenes(s: SceneState): SceneState {
  if (restProblem(s)) return s
  return decide(
    {
      ...s,
      opponentVp: s.opponentVp + 1,
      rests: s.rests + 1,
      log: [...s.log, 'The hero rests until the next day: opponent +1 VP'],
    },
    s,
  )
}
