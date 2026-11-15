import { rollDie, defaultRng, type Rng } from './dice'
import { describeRoll, findRoll, resolveRoll, type RollModifier, type RollResult } from './rolls'
import { POWER_LEVELS, type PowerLevel } from './une'
import type { UrbanEntry } from './plots'
import type { SceneType } from './scenes'

/**
 * Scene challenges (user rules, 2026-11-14; see CLAUDE.md "Urban adventure scenes"). Every scene has a
 * challenge; the challenge's result is the scene's result. A challenge is played in **steps**:
 * - **Check:** the player picks the fitting skill or save; 2d8 + modifiers vs DC **9 + ⌊T/2⌋**.
 * - **Fight:** a combat (not built yet: the player reports the result). A lost fight → a **DEX save** vs the
 *   same DC: success → the hero flees; failure → at random, **left for dead** (HP 1) or **captured** (HP =
 *   half max HP, and the next scene must be an Action scene to escape).
 * - Some challenges also have an automatic success, a nested Conflict scene, or a bribe.
 * Each scene type has its own list of challenges (`SCENE_CHALLENGES`), drawn at random when the scene
 * starts (user, 2026-11-14). A scene type without a list would let the player pick Check or Fight
 * (`manualChallenge`). Fights have a **difficulty** (1d8 + ⌊T/2⌋), rolled when the first fight comes up.
 */

export const CHALLENGE_KINDS = ['check', 'fight'] as const
export type ChallengeKind = (typeof CHALLENGE_KINDS)[number]
export const isChallengeKind = (v: unknown): v is ChallengeKind => (CHALLENGE_KINDS as readonly unknown[]).includes(v)

export const CHALLENGE_INFO: Record<ChallengeKind, { name: string; description: string }> = {
  check: { name: 'Check', description: 'Overcome it with a skill or save roll.' },
  fight: { name: 'Fight', description: 'Fight your way through.' },
}

/** The challenge DC for a threat level T: 9 + T/2 rounded down. */
export const challengeDc = (threat: number): number => 9 + Math.floor(threat / 2)

/** Urban fight difficulty (user, 2026-11-14): 1d8 + ⌊T/2⌋, plus any challenge bonus. For the combat system. */
export function rollFightDifficulty(threat: number, bonus = 0, rng: Rng = defaultRng): { total: number; log: string } {
  const die = rollDie(8, rng)
  const half = Math.floor(threat / 2)
  const total = die + half + bonus
  return { total, log: `Fight difficulty: 1d8 (${die}) + ${half}${bonus ? ` + ${bonus}` : ''} = ${total}` }
}

/** The save that decides whether a beaten hero gets away. */
export const FLEE_SAVE_ROLL = 'dexterity_save'

/** Rolls a check challenge: the chosen roll (from rolls.json) + the hero's modifiers vs the DC. */
export function rollCheckChallenge(
  rollKey: string,
  dc: number,
  modifiers: readonly RollModifier[],
  rng: Rng = defaultRng,
): { result: RollResult; log: string } {
  const roll = findRoll(rollKey)
  if (!roll) throw new Error(`Unknown roll "${rollKey}"`)
  const result = resolveRoll({ roll, modifiers, dc, rng })
  return { result, log: `Check: ${describeRoll(result)}` }
}

export type FightLoss = 'fled' | 'left_for_dead' | 'captured'

export const FIGHT_LOSS_INFO: Record<FightLoss, { name: string; description: string }> = {
  fled: { name: 'Fled', description: 'You get away.' },
  left_for_dead: { name: 'Left for dead', description: 'You are left for dead: HP drops to 1.' },
  captured: {
    name: 'Captured',
    description: 'You are captured: HP is half your max, and the next scene must be an Action scene to escape.',
  },
}

/** After a lost fight: the DEX save, then (on a failure) left for dead or captured, 50/50. */
export function rollFightLoss(
  dc: number,
  saveModifiers: readonly RollModifier[],
  rng: Rng = defaultRng,
): { save: RollResult; outcome: FightLoss; log: string[] } {
  const roll = findRoll(FLEE_SAVE_ROLL)
  if (!roll) throw new Error(`rolls.json has no "${FLEE_SAVE_ROLL}"`)
  const save = resolveRoll({ roll, modifiers: saveModifiers, dc, rng })
  const log = [`Fight lost. Flee: ${describeRoll(save)}`]
  if (save.success) return { save, outcome: 'fled', log: [...log, FIGHT_LOSS_INFO.fled.description] }
  const die = rollDie(2, rng)
  const outcome: FightLoss = die === 1 ? 'left_for_dead' : 'captured'
  return { save, outcome, log: [...log, `1d2 = ${die}: ${FIGHT_LOSS_INFO[outcome].description}`] }
}

/** The hero's HP after a lost fight (null = unchanged: fled, or no max HP known). */
export function fightLossHp(outcome: FightLoss, maxHp: number | null): number | null {
  if (outcome === 'left_for_dead') return 1
  if (outcome === 'captured' && maxHp !== null) return Math.max(1, Math.floor(maxHp / 2))
  return null
}

// ---------------------------------------------------------------- challenge lists (user, 2026-11-14)

/** One step of a challenge: what the hero faces now. */
export type ChallengeStep =
  /** A check (failure loses, or leads to a fight if the challenge says so). */
  | 'check'
  | 'fight'
  /** Nothing to roll: the hero succeeds. */
  | 'success'
  /** Bribe: a Conflict scene is played at once; its result is this challenge's result. */
  | 'conflict'
  /** Bribe: pay the actor's cost to succeed; can't (or won't) pay → fail. */
  | 'bribe'
  /** The player chooses: a harder check (DC + the challenge's bonus) or a fight (Plunder). */
  | 'choice'

export const CHALLENGE_STEPS: readonly ChallengeStep[] = ['check', 'fight', 'success', 'conflict', 'bribe', 'choice']
export const isChallengeStep = (v: unknown): v is ChallengeStep => (CHALLENGE_STEPS as readonly unknown[]).includes(v)

export const CHALLENGE_STEP_NAMES: Record<ChallengeStep, string> = {
  check: 'Check',
  fight: 'Fight',
  success: 'Success',
  conflict: 'Conflict scene',
  bribe: 'Bribe',
  choice: 'Check or fight',
}

export type ChallengeSubject = 'actor' | 'location'

type Steps = readonly ChallengeStep[]

export type ChallengeDef = {
  key: string
  name: string
  /** What the hero does; `{actor}`, `{location}` and `{subject}` are filled in. */
  text: string
  /** What the challenge is about (none, an actor or a location); one is picked at random when several are listed. */
  subjects: readonly ChallengeSubject[]
  /** The steps, in order: all must be won (e.g. a fight, then a check). Or use `d2Steps`. */
  steps?: Steps
  /** A 1d2 table of step sequences [on 1, on 2]. */
  d2Steps?: readonly [Steps, Steps]
  /** What each 1d2 face means, for display. */
  d2Text?: readonly [string, string]
  /** A failed check becomes a fight (the fight decides). */
  fightOnCheckFail?: boolean
  /** The opponent gains this many VP when the challenge ends (stake-out: the delay). */
  delayVp?: number
  /** When the challenge ends, win or lose, roll 1d2: on 1 the city's heat rises by 1. */
  heatOnD2?: boolean
  /** Winning raises the actor's power one step (they gain the means to help you). */
  powerUpOnSuccess?: boolean
  /** The actor's role label (default "Actor"). */
  actorLabel?: string
  /** Shown when drawing the actor. */
  actorNote?: string
  /** The actor is always a new NPC (an outsider). */
  newActorOnly?: boolean
  /** Recommend NPCs the hero already knows. */
  preferKnownActor?: boolean
  /** Offer the plot's target (victim) as the actor. */
  suggestTarget?: boolean
  /** Added to the fight difficulty (the antagonist's best warriors: +1). */
  fightDifficultyBonus?: number
  /** A `choice` step: the check's DC bonus if the player picks the check. */
  choiceCheckDcBonus?: number
}

/** The challenge's step sequence for a 1d2 result (null when it has no 1d2 table). */
export const challengePlan = (def: ChallengeDef, d2: number | null): Steps =>
  def.d2Steps ? def.d2Steps[(d2 ?? 1) - 1] : (def.steps ?? [])

/** Investigation challenges (user's list; wording is ours). Drawn with 1d10. */
export const INVESTIGATION_CHALLENGES: readonly ChallengeDef[] = [
  {
    key: 'hunt',
    name: 'Hunt up a contact',
    text: 'Hunt up {actor}, who can give you a Clue.',
    subjects: ['actor'],
    steps: ['check'],
  },
  {
    key: 'infiltrate',
    name: 'Infiltrate',
    text: 'Infiltrate {location} to find a Clue. If the check fails, you must fight.',
    subjects: ['location'],
    steps: ['check'],
    fightOnCheckFail: true,
  },
  {
    key: 'tail',
    name: 'Tail',
    text: 'Tail {actor} to a Clue. If the check fails, you must fight.',
    subjects: ['actor'],
    steps: ['check'],
    fightOnCheckFail: true,
  },
  {
    key: 'search',
    name: 'Search',
    text: 'Search {location} for a Clue.',
    subjects: ['location'],
    d2Steps: [['fight'], ['success']],
    d2Text: ['You are found out: fight.', 'You find it.'],
  },
  {
    key: 'stake_out',
    name: 'Stake out',
    text: 'Stake out {subject} and wait for a Clue. The delay gives the opponent 1 VP.',
    subjects: ['actor', 'location'],
    steps: ['check'],
    delayVp: 1,
  },
  { key: 'ambush', name: 'Ambush', text: 'Ambush {actor} for a Clue.', subjects: ['actor'], steps: ['fight'] },
  {
    key: 'trick',
    name: 'Trick',
    text: 'Trick {actor} into revealing a Clue.',
    subjects: ['actor'],
    d2Steps: [['fight'], ['success']],
    d2Text: ['They see through it: fight.', 'They fall for it.'],
  },
  {
    key: 'ally',
    name: 'Help from an ally',
    text: 'An ally, {actor}, can help you get a Clue.',
    subjects: ['actor'],
    d2Steps: [['fight'], ['check']],
    d2Text: ['Your ally is in danger: fight to protect them.', 'Help them with a check.'],
    actorLabel: 'Ally',
  },
  {
    key: 'bribe',
    name: 'Bribe',
    text: 'Bribe {actor} for a Clue.',
    subjects: ['actor'],
    d2Steps: [['conflict'], ['bribe']],
    d2Text: ['It goes wrong: play a Conflict scene now; win it to win this challenge.', 'They name a cost.'],
  },
  {
    key: 'found',
    name: 'Found',
    text: '{actor}, who has a Clue, finds you. You must fight.',
    subjects: ['actor'],
    steps: ['fight'],
  },
]

/** Conflict challenges (user's list, 2026-11-14; wording is ours). Drawn with 1d10. */
export const CONFLICT_CHALLENGES: readonly ChallengeDef[] = [
  { key: 'minion', name: 'Minion', text: "Fight one of the antagonist's minions.", subjects: [], steps: ['fight'] },
  {
    key: 'intimidate',
    name: 'Intimidate',
    text: 'Intimidate an associate of the antagonist.',
    subjects: [],
    steps: ['check'],
  },
  {
    key: 'support',
    name: 'Support a rival',
    text: 'Support {actor}, who works against the antagonist for their own reasons.',
    subjects: ['actor'],
    d2Steps: [['fight'], ['check']],
    d2Text: ['Trouble finds you both: fight.', 'Help them with a check.'],
    actorLabel: 'Rival of the foe',
  },
  {
    key: 'sabotage',
    name: 'Sabotage or steal',
    text: "Sabotage or steal something of the antagonist's. A check decides whether you destroy or take it.",
    subjects: [],
    d2Steps: [['fight', 'check'], ['check']],
    d2Text: ['It is guarded: fight, then the check.', 'Unguarded: just the check.'],
  },
  {
    key: 'ambushed',
    name: 'Ambushed',
    text: 'You are ambushed at {location}.',
    subjects: ['location'],
    steps: ['fight'],
  },
  {
    key: 'discredit',
    name: 'Discredit',
    text: 'Discredit or frame {actor}, an ally of the antagonist.',
    subjects: ['actor'],
    steps: ['check'],
    actorLabel: 'Ally of the foe',
  },
  {
    key: 'betrayal',
    name: 'Betrayal',
    text: '{actor} betrays you. You must fight.',
    subjects: ['actor'],
    steps: ['fight'],
    actorLabel: 'Betrayer',
    actorNote: 'A betrayal hurts most from someone you know.',
    preferKnownActor: true,
  },
  {
    key: 'outmaneuver',
    name: 'Outmaneuver an official',
    text: 'Outmaneuver a local official the antagonist has bribed or suborned. Afterwards, 1d2: on 1, the city heat rises by 1.',
    subjects: [],
    steps: ['check'],
    heatOnD2: true,
  },
  {
    key: 'favor',
    name: 'Do a favor',
    text: "Do {actor} a favor that gives them the means to help you. If you succeed, the actor's power rises.",
    subjects: ['actor'],
    d2Steps: [['fight', 'check'], ['check']],
    d2Text: ['There is trouble: fight, then the check.', 'Just the check.'],
    powerUpOnSuccess: true,
    actorLabel: 'Friend',
  },
  {
    key: 'outsider',
    name: 'Eliminate an outsider',
    text: 'Eliminate {actor}, an outsider the antagonist brought in to help. You must fight.',
    subjects: ['actor'],
    steps: ['fight'],
    actorLabel: 'Outsider',
    actorNote: 'An outsider: always a new NPC.',
    newActorOnly: true,
  },
]

/** Action challenges (user's list, 2026-11-14; wording is ours). Drawn with 1d10. */
export const ACTION_CHALLENGES: readonly ChallengeDef[] = [
  {
    key: 'turn_traitor',
    name: 'Turn a confidant',
    text: 'Convince {actor}, who is close to the antagonist, to betray them. If the check fails, you must fight.',
    subjects: ['actor'],
    steps: ['check'],
    fightOnCheckFail: true,
    actorLabel: 'Close to the foe',
  },
  {
    key: 'safe_house',
    name: 'Destroy a safe house',
    text: "Destroy one of the antagonist's safe houses or sanctums. A check decides whether you destroy it.",
    subjects: [],
    d2Steps: [['fight', 'check'], ['check']],
    d2Text: ['It is defended: fight, then the check.', 'Undefended: just the check.'],
  },
  {
    key: 'expose',
    name: 'Expose the antagonist',
    text: "Give the Clue that started this scene to {actor}, who makes sure the antagonist's deeds are widely known and condemned.",
    subjects: ['actor'],
    steps: ['check'],
    actorLabel: 'Messenger',
  },
  {
    key: 'best_warriors',
    name: 'Best warriors',
    text: "Face the antagonist's best warriors. You must fight (fight difficulty +1).",
    subjects: [],
    steps: ['fight'],
    fightDifficultyBonus: 1,
  },
  {
    key: 'plunder',
    name: 'Plunder',
    text: 'Plunder a resource the antagonist needs. Choose: a check at DC +2, or a fight.',
    subjects: [],
    steps: ['choice'],
    choiceCheckDcBonus: 2,
  },
  {
    key: 'destroy_information',
    name: 'Destroy information',
    text: 'Destroy information the antagonist needs. If the check fails, you must fight.',
    subjects: [],
    steps: ['check'],
    fightOnCheckFail: true,
  },
  {
    key: 'rally',
    name: 'Rally',
    text: 'Rally {actor} and their comrades to oppose the antagonist.',
    subjects: ['actor'],
    steps: ['check'],
    actorLabel: 'Leader',
  },
  {
    key: 'guide_out',
    name: 'Guide to safety',
    text: "Guide {actor} out of the antagonist's reach. A check decides whether they get away.",
    subjects: ['actor'],
    d2Steps: [['fight', 'check'], ['check']],
    d2Text: ['You are pursued: fight, then the check.', 'Just the check.'],
    actorLabel: 'To guide',
    actorNote: "The target (victim) of the plot, or someone else in the antagonist's reach.",
    suggestTarget: true,
  },
  {
    key: 'outside_authority',
    name: 'Bring in outside authority',
    text: 'Bring in an outside authority, {actor}, to oppose the antagonist.',
    subjects: ['actor'],
    steps: ['check'],
    actorLabel: 'Outside authority',
    actorNote: 'An outsider: always a new NPC.',
    newActorOnly: true,
  },
  {
    key: 'sabotage_tool',
    name: 'Sabotage a tool',
    text: 'Sabotage a tool the antagonist needs, so that it fails when they use it.',
    subjects: [],
    steps: ['check'],
  },
]

/** Each scene type's challenge list (empty = no list yet: the player picks Check or Fight). */
export const SCENE_CHALLENGES: Record<SceneType, readonly ChallengeDef[]> = {
  investigation: INVESTIGATION_CHALLENGES,
  conflict: CONFLICT_CHALLENGES,
  action: ACTION_CHALLENGES,
}

/**
 * The escape scene's fixed challenge (user, 2026-11-14): a captured hero chooses a check at DC +2 or a
 * fight. Not drawn from the Action list.
 */
export const ESCAPE_CHALLENGE: ChallengeDef = {
  key: 'escape',
  name: 'Escape',
  text: 'Break free from your captors. Choose: a check at DC +2, or a fight.',
  subjects: [],
  steps: ['choice'],
  choiceCheckDcBonus: 2,
}

export const findChallenge = (key: string | null): ChallengeDef | undefined =>
  key === null
    ? undefined
    : key === ESCAPE_CHALLENGE.key
      ? ESCAPE_CHALLENGE
      : Object.values(SCENE_CHALLENGES).flat().find((c) => c.key === key)

/** The escape scene's challenge, ready to play. */
export const escapeChallenge = (): SceneChallenge => ({ ...manualChallenge(), key: ESCAPE_CHALLENGE.key, step: 'choice' })

/** A scene's challenge as it is being played. */
export type SceneChallenge = {
  /** The drawn challenge's key; null = the player picks Check or Fight (no list for this scene type). */
  key: string | null
  subject: ChallengeSubject | null
  /** The actor's NPC id, once the player has drawn one. */
  actorId: string | null
  /** Urban location key (urban/location/). */
  location: string | null
  /** The 1d2 roll, for challenges with a 1d2 table. */
  d2: number | null
  /** The current step; null until the player picks one (manual challenges). */
  step: ChallengeStep | null
  /** Steps still to win after this one (e.g. the check after a fight). */
  next: ChallengeStep[]
  /** Added to the check's DC (Plunder's harder check). */
  checkDcBonus: number
  /** Rolled when the first fight of the challenge comes up (1d8 + ⌊T/2⌋ + bonus). */
  fightDifficulty: number | null
}

export const manualChallenge = (): SceneChallenge => ({
  key: null,
  subject: null,
  actorId: null,
  location: null,
  d2: null,
  step: null,
  next: [],
  checkDcBonus: 0,
  fightDifficulty: null,
})

/** Draws a challenge from the scene type's list, with its location and 1d2 roll. Null if the list is empty. */
export function drawChallenge(
  type: SceneType,
  locations: readonly UrbanEntry[],
  rng: Rng = defaultRng,
): { challenge: SceneChallenge; log: string } | null {
  const list = SCENE_CHALLENGES[type]
  if (list.length === 0) return null
  const n = rollDie(list.length, rng)
  const def = list[n - 1]
  const subject =
    def.subjects.length === 0
      ? null
      : def.subjects.length === 1
        ? def.subjects[0]
        : def.subjects[rollDie(def.subjects.length, rng) - 1]
  const location = subject === 'location' && locations.length ? locations[rollDie(locations.length, rng) - 1] : null
  const d2 = def.d2Steps ? rollDie(2, rng) : null
  const [step, ...next] = challengePlan(def, d2)
  const parts = [`Challenge (1d${list.length} = ${n}): ${def.name}`]
  if (def.subjects.length > 1) parts.push(`subject: ${subject}`)
  if (location) parts.push(`location: ${location.name.toLowerCase()}`)
  if (d2 !== null) parts.push(`1d2 = ${d2}: ${def.d2Text?.[d2 - 1] ?? [step, ...next].join(', then ')}`)
  return {
    challenge: {
      ...manualChallenge(),
      key: def.key,
      subject,
      location: location?.key ?? null,
      d2,
      step,
      next,
    },
    log: parts.join('; '),
  }
}

/** The challenge's text with its actor and location filled in. */
export function challengeText(
  def: ChallengeDef,
  c: SceneChallenge,
  actorName: string | null,
  locationName: string | null,
): string {
  const actor = actorName ?? 'an actor'
  const location = locationName ? `the ${locationName.toLowerCase()}` : 'a location'
  const subject = c.subject === 'location' ? location : actor
  const text = def.text.replaceAll('{actor}', actor).replaceAll('{location}', location).replaceAll('{subject}', subject)
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** The challenge still needs an actor before it can be played. */
export const needsActor = (c: SceneChallenge): boolean => c.subject === 'actor' && c.actorId === null

/**
 * A bribe's cost (Claude's formula; the user asked for one that scales with the actor's power): power rank
 * (much weaker 1 … much stronger 5; unknown = comparable) × threat T × 10 gp, in cp.
 */
export function bribeCostCp(power: PowerLevel | null, threat: number): number {
  const rank = power ? POWER_LEVELS.indexOf(power) + 1 : 3
  return rank * Math.max(1, threat) * 10 * 100
}
