import rollData from './rolls.json'
import type { Ability } from '../character/character'
import { rollDie, defaultRng, type Rng } from './dice'
import { getAbilityModifier } from './abilityModifiers'
import { indexByKey } from './dataFiles'

/**
 * Rolls, D&D 5th edition style, except the dice: **checks (skills and saves) roll 2d8** (user decision:
 * "most checks are 2d8"), attack rolls roll 1d20. A roll type may set `dice` for an exception.
 *   total = dice + ability modifier (+ attack bonus for attack rolls) + other bonuses
 *   The ability modifier always comes from the Scarlet Heroes table (not 5e's formula, and not
 *   the sheet's SH/BF display toggle). A missing score counts as +0.
 *   success when total ≥ DC (the target's AC for attacks).
 * - Advantage: roll the dice twice, keep the higher total. Disadvantage: keep the lower. Both cancel out.
 * - Attack rolls only: a natural 20 always hits (critical), a natural 1 always misses.
 *   Ability checks have no automatic success or failure.
 */

/** Stat names used in rolls.json. */
export const STAT_ABILITY = {
  strength: 'str',
  dexterity: 'dex',
  constitution: 'con',
  intelligence: 'int',
  wisdom: 'wis',
  charisma: 'cha',
} as const satisfies Record<string, Ability>
export type RollStat = keyof typeof STAT_ABILITY

export type RollDefinition = {
  key: string
  name: string
  stat: RollStat
  /** Attack rolls add the hero's attack bonus, and natural 1/20 auto-miss/hit. */
  attack?: boolean
  /** The dice rolled, "<count>d<sides>" ("1d20" if not set; "2d8" for saves). */
  dice: string
}

/** Count and sides of a roll type's dice. */
export function rollDiceShape(roll: Pick<RollDefinition, 'dice'>): { count: number; sides: number } {
  const m = /^(\d+)d(\d+)$/.exec(roll.dice)
  if (!m) throw new Error(`bad roll dice "${roll.dice}"`)
  return { count: Number(m[1]), sides: Number(m[2]) }
}

export function isRollStat(s: string): s is RollStat {
  return s in STAT_ABILITY
}

/** Dice a check rolls when rolls.json doesn't say (user decision: most checks are 2d8). */
export const DEFAULT_CHECK_DICE = '2d8'
/** Attack rolls are always d20 (natural 1 / 20 rules). */
export const ATTACK_DICE = '1d20'

/** A rolls.json entry, checked: known stat, valid dice (default 2d8, or 1d20 for attacks). */
export function resolveRollType(r: { key: string; name: string; stat: string; attack?: boolean; dice?: string }): RollDefinition {
  if (!isRollStat(r.stat)) throw new Error(`rolls.json: "${r.key}" has unknown stat "${r.stat}"`)
  const dice = (r.dice ?? (r.attack ? ATTACK_DICE : DEFAULT_CHECK_DICE)).trim()
  if (!/^\d+d\d+$/.test(dice)) throw new Error(`rolls.json: "${r.key}" has bad dice "${dice}"`)
  if (r.attack && dice !== ATTACK_DICE) throw new Error(`rolls.json: attack roll "${r.key}" must be 1d20`)
  return { ...r, stat: r.stat, dice }
}

export const ROLLS: readonly RollDefinition[] = rollData.map(resolveRollType)

const ROLL_INDEX = indexByKey(ROLLS)

export function findRoll(key: string): RollDefinition | undefined {
  return ROLL_INDEX.get(key)
}

export const rollAbility = (roll: RollDefinition): Ability => STAT_ABILITY[roll.stat]

export type AbilityScores = Readonly<Record<Ability, number | null>>

/** Modifier for a stat in rolls: Scarlet Heroes table, missing score → 0. */
export function rollStatModifier(scores: AbilityScores, stat: RollStat): number {
  return getAbilityModifier(scores[STAT_ABILITY[stat]], 'scarletHeroes') ?? 0
}

/**
 * THE difficulty scale, used throughout the app (user decision): "a Simple check" means DC 9, and so on.
 * Built for 2d8 rolls (saves). Ordinary poison is Hard (13).
 */
export const DIFFICULTIES = {
  simple: 9,
  average: 11,
  hard: 13,
  extreme: 15,
  heroic: 17,
} as const
export type Difficulty = keyof typeof DIFFICULTIES

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  simple: 'Simple',
  average: 'Average',
  hard: 'Hard',
  extreme: 'Extreme',
  heroic: 'Heroic',
}

/** "Hard" for 13; null for a DC that isn't on the scale. */
export function difficultyName(dc: number): string | null {
  const hit = (Object.keys(DIFFICULTIES) as Difficulty[]).find((d) => DIFFICULTIES[d] === dc)
  return hit ? DIFFICULTY_LABELS[hit] : null
}

export type RollMode = 'normal' | 'advantage' | 'disadvantage'

/** One named modifier in a roll, e.g. { source: 'Guide', amount: 2 }. */
export type RollModifier = { source: string; amount: number }

export type RollInput = {
  roll: RollDefinition
  /** Modifiers already worked out by the caller (ability mod, attack bonus, specialists…). */
  modifiers: readonly RollModifier[]
  mode?: RollMode
  /** Target number (DC, or AC for attacks). Omit for an open roll with no pass/fail. */
  dc?: number
  rng?: Rng
}

export type RollResult = {
  roll: RollDefinition
  mode: RollMode
  /** Each throw's dice faces (two throws with advantage/disadvantage), e.g. [[3, 6]] for 2d8. */
  throws: number[][]
  /** The total of the dice that count (the kept throw), before modifiers. */
  natural: number
  modifiers: RollModifier[]
  total: number
  dc?: number
  /** Undefined when there is no DC. */
  success?: boolean
  /** Attack rolls only: natural 20. */
  critical: boolean
  /** Attack rolls only: natural 1. */
  fumble: boolean
}

/** Advantage and disadvantage cancel out when both apply (5e). */
export function combineModes(advantage: boolean, disadvantage: boolean): RollMode {
  if (advantage === disadvantage) return 'normal'
  return advantage ? 'advantage' : 'disadvantage'
}

export function resolveRoll({
  roll,
  modifiers,
  mode = 'normal',
  dc,
  rng = defaultRng,
}: RollInput): RollResult {
  const { count, sides } = rollDiceShape(roll)
  const throwDice = () => Array.from({ length: count }, () => rollDie(sides, rng))
  const throws = mode === 'normal' ? [throwDice()] : [throwDice(), throwDice()]
  const sums = throws.map((t) => t.reduce((a, b) => a + b, 0))
  const natural =
    mode === 'advantage' ? Math.max(...sums) : mode === 'disadvantage' ? Math.min(...sums) : sums[0]
  const kept = modifiers.filter((m) => m.amount !== 0)
  const total = natural + kept.reduce((sum, m) => sum + m.amount, 0)
  const critical = !!roll.attack && natural === 20
  const fumble = !!roll.attack && natural === 1
  const success =
    dc === undefined ? undefined : critical ? true : fumble ? false : total >= dc
  return { roll, mode, throws, natural, modifiers: kept, total, dc, success, critical, fumble }
}

/**
 * The hero's own modifiers for a roll: the roll's ability modifier, plus the attack bonus on attack
 * rolls. Add situational ones (specialists, etc.) on top. For weapon attacks use
 * weaponAttackModifiers (src/rules/attack.ts), which picks the weapon's best stat instead.
 */
export function heroRollModifiers(
  roll: RollDefinition,
  scores: AbilityScores,
  attackBonus = 0,
): RollModifier[] {
  const mods: RollModifier[] = [{ source: roll.stat, amount: rollStatModifier(scores, roll.stat) }]
  if (roll.attack) mods.push({ source: 'attack bonus', amount: attackBonus })
  return mods
}

/**
 * Log line for the player to audit, e.g. "athletics roll: d20 (14) +2 strength +2 Porter = 18 vs DC 15: success"
 * or "wisdom save: 2d8 (3+6 = 9) +1 wisdom = 10 vs DC 13 (Hard): failure".
 */
export function describeRoll(r: RollResult): string {
  const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`)
  const name = r.roll.dice === '1d20' ? 'd20' : r.roll.dice
  const showThrow = (t: number[]) =>
    t.length === 1 ? `${t[0]}` : `${t.join('+')} = ${t.reduce((a, b) => a + b, 0)}`
  const dice =
    r.mode === 'normal'
      ? `${name} (${showThrow(r.throws[0])})`
      : `${name} ${r.mode} (${r.throws.map(showThrow).join(', ')} → ${r.natural})`
  const mods = r.modifiers.map((m) => ` ${sign(m.amount)} ${m.source}`).join('')
  let text = `${r.roll.name}: ${dice}${mods} = ${r.total}`
  if (r.dc !== undefined) {
    const named = r.roll.attack ? null : difficultyName(r.dc)
    text += ` vs ${r.roll.attack ? 'AC' : 'DC'} ${r.dc}${named ? ` (${named})` : ''}`
  }
  if (r.critical) text += ': natural 20, critical hit'
  else if (r.fumble) text += ': natural 1, miss'
  else if (r.success !== undefined) text += r.success ? ': success' : ': failure'
  return text
}
