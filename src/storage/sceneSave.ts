import { emptyScenes, isSceneType, type SceneRecord, type SceneState } from '../rules/scenes'
import { isChallengeStep, manualChallenge, type SceneChallenge } from '../rules/challenges'
import type { ActiveScene } from '../rules/scenes'

/** Reads a saved urban scene state (part of the adventure save), tolerating damage. Null if unusable. */
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const count = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : 0)

function readRecord(v: unknown): SceneRecord | null {
  if (!isObject(v) || !isSceneType(v.type) || typeof v.success !== 'boolean') return null
  return {
    type: v.type,
    final: v.final === true,
    showdown: v.showdown === true,
    escape: v.escape === true,
    challenge: typeof v.challenge === 'string' ? v.challenge : null,
    success: v.success,
  }
}

const strOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null)

/** Saves from before challenge lists stored "check" / "fight" (or null) as the challenge. */
function readChallenge(v: unknown): SceneChallenge {
  if (isChallengeStep(v)) return { ...manualChallenge(), step: v }
  if (!isObject(v)) return manualChallenge()
  return {
    key: strOrNull(v.key),
    subject: v.subject === 'actor' || v.subject === 'location' ? v.subject : null,
    actorId: strOrNull(v.actorId),
    location: strOrNull(v.location),
    d2: v.d2 === 1 || v.d2 === 2 ? v.d2 : null,
    step: isChallengeStep(v.step) ? v.step : null,
    next: Array.isArray(v.next) ? v.next.filter(isChallengeStep) : [],
    checkDcBonus: typeof v.checkDcBonus === 'number' ? v.checkDcBonus : 0,
    fightDifficulty: typeof v.fightDifficulty === 'number' ? v.fightDifficulty : null,
  }
}

function readActive(a: unknown): ActiveScene | null {
  if (!isObject(a) || !isSceneType(a.type)) return null
  return {
    type: a.type,
    final: a.final === true,
    showdown: a.showdown === true,
    escape: a.escape === true,
    challenge: readChallenge(a.challenge),
  }
}

export function readScenes(v: unknown): SceneState | null {
  if (!isObject(v)) return null
  return {
    ...emptyScenes(),
    heroVp: count(v.heroVp),
    opponentVp: count(v.opponentVp),
    clues: count(v.clues),
    active: readActive(v.active),
    history: Array.isArray(v.history) ? v.history.map(readRecord).filter((r): r is SceneRecord => r !== null) : [],
    rests: count(v.rests),
    outcome: v.outcome === 'won' || v.outcome === 'lost' ? v.outcome : null,
    captured: v.captured === true,
    suspended: readActive(v.suspended),
    log: Array.isArray(v.log) ? v.log.filter((l): l is string => typeof l === 'string') : [],
  }
}
