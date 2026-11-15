import { rollDie, defaultRng, type Rng } from './dice'

/**
 * NPC generation and interaction with the procedures of **UNE: The Universal NPC Emulator** (revised,
 * Conjecture Games). User decisions (2026-11-13):
 * - UNE's word tables are the user's private data (`ref/une/une.json`, gitignored); original placeholder
 *   lists are used when it is missing (see `src/data/une/README.md`). The dice ranges below are mechanics.
 * - **R-level comes from the adventure threat:** 3 + (T − hero level), clamped to 1–5 (Standard without an adventure).
 * - Table 6's "neutral" row skips 61–70: **a roll there is rerolled**.
 * - Modules: NPC Creator (concept, power, motivations), Relationship + Mood, Bearing + Focus, Rivals.
 */

// ---------------------------------------------------------------- word tables (data)

export type BearingColumn = { demeanor: string; max: number; words: string[] }
export type FocusEntry = { max: number; value: string }

export type UneTables = {
  source: string
  modifiers: string[]
  nouns: string[]
  motivationVerbs: string[]
  /** Split into MOTIVATION_COLUMNS equal columns for the "no two nouns from one column" rule. */
  motivationNouns: string[]
  bearing: BearingColumn[]
  focus: FocusEntry[]
}

export const MOTIVATION_COLUMNS = 5

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

function wordList(v: unknown, field: string): string[] {
  if (!Array.isArray(v) || v.length === 0 || !v.every((w) => typeof w === 'string' && w.trim()))
    throw new Error(`UNE tables: "${field}" must be a non-empty list of words`)
  return v as string[]
}

/** Entries chosen by d100 against increasing `max` values ending at 100. */
function checkRanges(entries: { max: number }[], field: string): void {
  if (entries.length === 0) throw new Error(`UNE tables: "${field}" is empty`)
  let prev = 0
  for (const e of entries) {
    if (!Number.isInteger(e.max) || e.max <= prev || e.max > 100)
      throw new Error(`UNE tables: "${field}" max values must increase from 1 to 100`)
    prev = e.max
  }
  if (prev !== 100) throw new Error(`UNE tables: the last "${field}" max must be 100`)
}

/** Checks and converts the raw JSON (see src/data/une/README.md). Throws on bad data. */
export function resolveUneTables(raw: unknown): UneTables {
  if (!isObject(raw)) throw new Error('UNE tables: expected a JSON object')
  const motivationNouns = wordList(raw.motivation_noun, 'motivation_noun')
  if (motivationNouns.length % MOTIVATION_COLUMNS !== 0)
    throw new Error(`UNE tables: "motivation_noun" length must be a multiple of ${MOTIVATION_COLUMNS}`)
  if (!Array.isArray(raw.bearing)) throw new Error('UNE tables: "bearing" must be a list')
  const bearing = raw.bearing.map((b, i): BearingColumn => {
    if (!isObject(b) || typeof b.demeanor !== 'string' || !b.demeanor.trim() || typeof b.max !== 'number')
      throw new Error(`UNE tables: bearing #${i + 1} needs "demeanor", "max" and "words"`)
    return { demeanor: b.demeanor, max: b.max, words: wordList(b.words, `bearing.${b.demeanor}.words`) }
  })
  checkRanges(bearing, 'bearing')
  if (new Set(bearing.map((b) => b.demeanor)).size !== bearing.length)
    throw new Error('UNE tables: bearing demeanors must be unique')
  if (!Array.isArray(raw.focus)) throw new Error('UNE tables: "focus" must be a list')
  const focus = raw.focus.map((f, i): FocusEntry => {
    if (!isObject(f) || typeof f.value !== 'string' || !f.value.trim() || typeof f.max !== 'number')
      throw new Error(`UNE tables: focus #${i + 1} needs "max" and "value"`)
    return { max: f.max, value: f.value }
  })
  checkRanges(focus, 'focus')
  return {
    source: typeof raw.source === 'string' ? raw.source : '',
    modifiers: wordList(raw.npc_modifier, 'npc_modifier'),
    nouns: wordList(raw.npc_noun, 'npc_noun'),
    motivationVerbs: wordList(raw.motivation_verb, 'motivation_verb'),
    motivationNouns,
    bearing,
    focus,
  }
}

/** A roll on a word list: d(list length). */
export type WordRoll = { roll: number; value: string }

function rollWord(list: string[], rng: Rng): WordRoll {
  const roll = rollDie(list.length, rng)
  return { roll, value: list[roll - 1] }
}

/** Safety net for "reroll" rules, so a broken RNG can't hang the app. */
const MAX_REROLLS = 1000

const byMax = <T extends { max: number }>(entries: T[], roll: number): T => entries.find((e) => roll <= e.max)!

// ---------------------------------------------------------------- power level (Table 3)

export const R_LEVEL_NAMES = { 1: 'Order', 2: 'Calm', 3: 'Standard', 4: 'Disarray', 5: 'Chaos' } as const
export type RLevel = keyof typeof R_LEVEL_NAMES
export const STANDARD_R_LEVEL: RLevel = 3

export const POWER_LEVELS = ['much_weaker', 'slightly_weaker', 'comparable', 'slightly_stronger', 'much_stronger'] as const
export type PowerLevel = (typeof POWER_LEVELS)[number]
export const POWER_LEVEL_LABELS: Record<PowerLevel, string> = {
  much_weaker: 'much weaker than you',
  slightly_weaker: 'slightly weaker than you',
  comparable: 'comparable to you',
  slightly_stronger: 'slightly stronger than you',
  much_stronger: 'much stronger than you',
}
export const isPowerLevel = (v: unknown): v is PowerLevel => (POWER_LEVELS as readonly unknown[]).includes(v)

/** One power level up, capped at much stronger (unknown counts as comparable). */
export function raisePowerLevel(power: PowerLevel | null): PowerLevel {
  const i = POWER_LEVELS.indexOf(power ?? 'comparable')
  return POWER_LEVELS[Math.min(POWER_LEVELS.length - 1, i + 1)]
}

/** d100 upper bounds for much weaker, slightly weaker, comparable, slightly stronger (much stronger: the rest). */
const POWER_TABLE: Record<RLevel, readonly [number, number, number, number]> = {
  1: [2, 10, 90, 98],
  2: [4, 15, 85, 96],
  3: [5, 20, 80, 95],
  4: [8, 25, 75, 92],
  5: [12, 30, 70, 88],
}

/** User rule: the adventure's threat sets the R-level, 3 + (T − hero level), clamped to 1–5. */
export function rLevelFromThreat(threat: number, heroLevel: number): RLevel {
  return Math.min(5, Math.max(1, 3 + Math.round(threat - heroLevel))) as RLevel
}

export function rollPowerLevel(rLevel: RLevel, rng: Rng = defaultRng): { power: PowerLevel; roll: number } {
  const roll = rollDie(100, rng)
  const i = POWER_TABLE[rLevel].findIndex((max) => roll <= max)
  return { power: POWER_LEVELS[i === -1 ? 4 : i], roll }
}

// ---------------------------------------------------------------- NPC Creator

export type Motivation = { verb: string; noun: string }
export type NpcProfile = {
  modifier: string
  noun: string
  /** Null when the optional power step was skipped. */
  power: PowerLevel | null
  motivations: Motivation[]
}

export const MOTIVATION_COUNT = 3

export type MotivationRoll = Motivation & { verbRoll: number; nounRoll: number; rerolled: number[] }

/**
 * Rolls motivations (verb + noun). A noun from a column (1–20, 21–40, …) already used by an earlier
 * noun is rerolled; verbs are never rerolled.
 */
export function rollMotivations(tables: UneTables, rng: Rng = defaultRng, count = MOTIVATION_COUNT): MotivationRoll[] {
  const size = tables.motivationNouns.length / MOTIVATION_COLUMNS
  const columnOf = (roll: number) => Math.ceil(roll / size)
  const used = new Set<number>()
  const out: MotivationRoll[] = []
  for (let i = 0; i < Math.min(count, MOTIVATION_COLUMNS); i++) {
    const verb = rollWord(tables.motivationVerbs, rng)
    const rerolled: number[] = []
    let noun = rollWord(tables.motivationNouns, rng)
    while (used.has(columnOf(noun.roll))) {
      if (rerolled.length >= MAX_REROLLS) throw new Error('rollMotivations: no result after too many rerolls (bad RNG?)')
      rerolled.push(noun.roll)
      noun = rollWord(tables.motivationNouns, rng)
    }
    used.add(columnOf(noun.roll))
    out.push({ verb: verb.value, noun: noun.value, verbRoll: verb.roll, nounRoll: noun.roll, rerolled })
  }
  return out
}

export type GeneratedProfile = { profile: NpcProfile; log: string[] }

/** The whole NPC Creator: concept (modifier + noun), optional power level, and three motivations. */
export function generateProfile(
  tables: UneTables,
  options: { rLevel: RLevel | null; power?: PowerLevel; minPower?: PowerLevel | null },
  rng: Rng = defaultRng,
): GeneratedProfile {
  const modifier = rollWord(tables.modifiers, rng)
  const noun = rollWord(tables.nouns, rng)
  const log = [`Concept: ${modifier.value} (${modifier.roll}) ${noun.value} (${noun.roll})`]
  let power: PowerLevel | null = options.power ?? null
  if (options.power) log.push(`Power: ${POWER_LEVEL_LABELS[options.power]} (set)`)
  else if (options.rLevel !== null) {
    const p = rollPowerLevel(options.rLevel, rng)
    power = p.power
    log.push(`Power: ${POWER_LEVEL_LABELS[p.power]} (d100 = ${p.roll}, R-level ${options.rLevel} ${R_LEVEL_NAMES[options.rLevel]})`)
  }
  const min = options.minPower
  if (min && (power === null || POWER_LEVELS.indexOf(power) < POWER_LEVELS.indexOf(min))) {
    power = min
    log.push(`Power raised to ${POWER_LEVEL_LABELS[min]} (this role needs at least that)`)
  }
  const motivations = rollMotivations(tables, rng)
  for (const m of motivations) {
    const re = m.rerolled.length ? `; same column, rerolled ${m.rerolled.join(', ')}` : ''
    log.push(`Motivation: ${m.verb} (${m.verbRoll}) ${m.noun} (${m.nounRoll}${re})`)
  }
  return {
    profile: {
      modifier: modifier.value,
      noun: noun.value,
      power,
      motivations: motivations.map(({ verb, noun }) => ({ verb, noun })),
    },
    log,
  }
}

const capitalize = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)
const article = (word: string) => (/^[aeiou]/i.test(word) ? 'an' : 'a')

/** "guard" → "guards", "possess" → "possesses", "bury" → "buries". */
export function thirdPerson(verb: string): string {
  if (/[^aeiou]y$/.test(verb)) return verb.slice(0, -1) + 'ies'
  if (/(s|sh|ch|x|z|o)$/.test(verb)) return verb + 'es'
  return verb + 's'
}

/** A default name for a generated NPC: "Inept actor". */
export const profileTitle = (p: NpcProfile): string => capitalize(`${p.modifier} ${p.noun}`)

function listJoin(items: string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`
}

/** "An inept actor, slightly stronger than you, who guards moderation, abuses pleasure, and communicates prosperity." */
export function describeProfile(p: NpcProfile): string {
  const head = `${capitalize(article(p.modifier))} ${p.modifier} ${p.noun}`
  const power = p.power ? `, ${POWER_LEVEL_LABELS[p.power]},` : ''
  const motives = listJoin(p.motivations.map((m) => `${thirdPerson(m.verb)} ${m.noun}`))
  return motives ? `${head}${power} who ${motives}.` : `${head}${power.replace(/,$/, '')}.`
}

// ---------------------------------------------------------------- relationship and mood (Table 6)

/** The long-term relationship of an NPC toward someone (the hero, or another NPC). Set by the player. */
export const RELATIONSHIPS = ['loved', 'friendly', 'peaceful', 'neutral', 'distrustful', 'hostile', 'hated'] as const
export type Relationship = (typeof RELATIONSHIPS)[number]
export const DEFAULT_RELATIONSHIP: Relationship = 'neutral'
export const isRelationship = (v: unknown): v is Relationship => (RELATIONSHIPS as readonly unknown[]).includes(v)

/** The NPC's mood in this conversation. */
export const MOODS = ['withdrawn', 'guarded', 'cautious', 'neutral', 'sociable', 'helpful', 'forthcoming'] as const
export type Mood = (typeof MOODS)[number]
export const isMood = (v: unknown): v is Mood => (MOODS as readonly unknown[]).includes(v)

type Range = readonly [number, number]
/** d100 ranges per mood (in MOODS order). A roll outside every range is rerolled (the neutral row's 61–70 gap). */
export const MOOD_TABLE: Record<Relationship, readonly Range[]> = {
  loved: [[1, 1], [2, 6], [7, 16], [17, 31], [32, 70], [71, 85], [86, 100]],
  friendly: [[1, 2], [3, 8], [9, 20], [21, 40], [41, 76], [77, 89], [90, 100]],
  peaceful: [[1, 3], [4, 11], [12, 25], [26, 55], [56, 82], [83, 93], [94, 100]],
  neutral: [[1, 5], [6, 15], [16, 30], [31, 60], [71, 85], [86, 95], [96, 100]],
  distrustful: [[1, 7], [8, 18], [19, 46], [47, 76], [77, 90], [91, 97], [98, 100]],
  hostile: [[1, 11], [12, 24], [25, 61], [62, 81], [82, 93], [94, 98], [99, 100]],
  hated: [[1, 15], [16, 30], [31, 69], [70, 84], [85, 94], [95, 99], [100, 100]],
}

export type MoodRoll = { mood: Mood; roll: number; rerolled: number[] }

export function rollMood(relationship: Relationship, rng: Rng = defaultRng): MoodRoll {
  const rerolled: number[] = []
  for (let i = 0; i < MAX_REROLLS; i++) {
    const roll = rollDie(100, rng)
    const index = MOOD_TABLE[relationship].findIndex(([lo, hi]) => roll >= lo && roll <= hi)
    if (index !== -1) return { mood: MOODS[index], roll, rerolled }
    rerolled.push(roll)
  }
  throw new Error('rollMood: no result after too many rerolls (bad RNG?)')
}

export function describeMood(relationship: Relationship, m: MoodRoll): string {
  const re = m.rerolled.length ? `, rerolled ${m.rerolled.join(', ')}` : ''
  return `Mood: ${m.mood} (d100 = ${m.roll}${re}; relationship ${relationship})`
}

// ---------------------------------------------------------------- bearing and focus (Tables 7 and 8)

export type BearingRoll = { demeanor: string; demeanorRoll: number | null; word: string; wordRoll: number }

/** Rolls a bearing. `demeanor` (when the facts decide it) skips the demeanor roll. */
export function rollBearing(tables: UneTables, rng: Rng = defaultRng, demeanor?: string): BearingRoll {
  let column: BearingColumn | undefined
  let demeanorRoll: number | null = null
  if (demeanor) {
    column = tables.bearing.find((b) => b.demeanor === demeanor)
    if (!column) throw new Error(`Unknown demeanor "${demeanor}"`)
  } else {
    demeanorRoll = rollDie(100, rng)
    column = byMax(tables.bearing, demeanorRoll)
  }
  const word = rollWord(column.words, rng)
  return { demeanor: column.demeanor, demeanorRoll, word: word.value, wordRoll: word.roll }
}

export function rollFocus(tables: UneTables, rng: Rng = defaultRng): { focus: string; roll: number } {
  const roll = rollDie(100, rng)
  return { focus: byMax(tables.focus, roll).value, roll }
}

export type Discussion = { demeanor: string; word: string; focus: string }
export type DiscussionRoll = Discussion & { log: string }

/** What the NPC wants to talk about: bearing (demeanor + word) and focus. */
export function rollDiscussion(tables: UneTables, rng: Rng = defaultRng, demeanor?: string): DiscussionRoll {
  const b = rollBearing(tables, rng, demeanor)
  const f = rollFocus(tables, rng)
  const d = b.demeanorRoll === null ? `${b.demeanor} (chosen)` : `${b.demeanor} (d100 = ${b.demeanorRoll})`
  return {
    demeanor: b.demeanor,
    word: b.word,
    focus: f.focus,
    log: `Bearing: ${d}, ${b.word} (${b.wordRoll}); focus: ${f.focus} (d100 = ${f.roll})`,
  }
}

/** "Speaks of madness (insane) regarding your allies." */
export function describeDiscussion(d: Discussion): string {
  const focus = /^the /i.test(d.focus) ? d.focus : `your ${d.focus}`
  return `Speaks of ${d.word} (${d.demeanor}) regarding ${focus}.`
}

// ---------------------------------------------------------------- rivals (Appendix II)

export const RIVAL_ROLES = ['leader', 'second', 'lackey'] as const
export type RivalRole = (typeof RIVAL_ROLES)[number]
export const isRivalRole = (v: unknown): v is RivalRole => (RIVAL_ROLES as readonly unknown[]).includes(v)
export const RIVAL_ROLE_LABELS: Record<RivalRole, string> = {
  leader: 'Leader',
  second: 'Second',
  lackey: 'Lackey',
}
/** UNE: the leader is a bit stronger than the party, the second about the same, the lackey weaker. */
export const RIVAL_POWER: Record<RivalRole, PowerLevel> = {
  leader: 'slightly_stronger',
  second: 'comparable',
  lackey: 'slightly_weaker',
}

export type Rival = { role: RivalRole; profile: NpcProfile; bearing: BearingRoll; log: string[] }
/** How two rivals regard each other (reciprocated): a relationship (player's choice) and a rolled mood. */
export type RivalPair = { a: number; b: number; relationship: Relationship; mood: MoodRoll }
export type RivalParty = { rivals: Rival[]; pairs: RivalPair[] }

/**
 * A party of three rivals: each rolled with the NPC Creator (power set by role), their usual bearing
 * toward the hero, and the mood between each pair (relationship neutral until the player changes it).
 */
export function generateRivals(tables: UneTables, rng: Rng = defaultRng): RivalParty {
  const rivals = RIVAL_ROLES.map((role): Rival => {
    const { profile, log } = generateProfile(tables, { rLevel: null, power: RIVAL_POWER[role] }, rng)
    const bearing = rollBearing(tables, rng)
    log.push(`Usual bearing toward you: ${bearing.word} (${bearing.demeanor}; d100 = ${bearing.demeanorRoll}, ${bearing.wordRoll})`)
    return { role, profile, bearing, log }
  })
  const pairs: RivalPair[] = [
    [0, 1],
    [0, 2],
    [1, 2],
  ].map(([a, b]) => ({ a, b, relationship: DEFAULT_RELATIONSHIP, mood: rollMood(DEFAULT_RELATIONSHIP, rng) }))
  return { rivals, pairs }
}

/** Gives rival `index` a role; the rival who had it takes the old one. Power follows the role. */
export function assignRivalRole(party: RivalParty, index: number, role: RivalRole): RivalParty {
  const old = party.rivals[index]?.role
  if (!old || old === role) return party
  const withRole = (r: Rival, next: RivalRole): Rival => ({ ...r, role: next, profile: { ...r.profile, power: RIVAL_POWER[next] } })
  return {
    ...party,
    rivals: party.rivals.map((r, i) => (i === index ? withRole(r, role) : r.role === role ? withRole(r, old) : r)),
  }
}

/** Sets how two rivals regard each other and rolls their mood again for the new relationship. */
export function setRivalPairRelationship(
  party: RivalParty,
  pairIndex: number,
  relationship: Relationship,
  rng: Rng = defaultRng,
): RivalParty {
  const pair = party.pairs[pairIndex]
  if (!pair) return party
  return {
    ...party,
    pairs: party.pairs.map((p, i) => (i === pairIndex ? { ...p, relationship, mood: rollMood(relationship, rng) } : p)),
  }
}
