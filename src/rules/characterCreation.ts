import { ABILITIES, createEmptyCharacter, type Ability, type Character } from '../character/character'
import { computeAttackBonus, computeMaxHp, type ClassDefinition } from './classes'
import { defaultRng, rollDice, rollDie, type DiceRoll, type Rng } from './dice'
import { xpForLevel } from './experience'
import { toCopper } from './money'
import { allSpells, classSpellLevel, type ResolvedSpell } from './spells'

/**
 * Character creation (user decisions, 2026-11-13):
 * - Pick a class first. Max HP uses the Scarlet Heroes formula (computeMaxHp at level 1); attack bonus
 *   and Fray Die come from the class.
 * - Abilities: roll 4d6 and drop the lowest die, six times (same 3–18 range as 3d6, but low scores are
 *   rarer: a solo hero needs slightly better stats). **If no roll reaches 16, the highest roll becomes 16.**
 *   The player then arranges the six results among the abilities as they like.
 * - Starting money: 3d6 × 10 gp.
 * - Spellbook casters (Magic User) pick 2 + INT mod different 1st-level spells for their spellbook
 *   (at least 1; the minimum is Claude's choice for very low INT).
 */

/** A roll of 4d6, keeping the best three. */
export type AbilityRoll = {
  /** All four dice, as rolled. */
  dice: number[]
  /** Index in `dice` of the die dropped (the lowest; the first one if tied). */
  dropped: number
  /** Sum of the kept three, or 16 if raised by the 16 rule. */
  total: number
  /** Raised to 16 because no roll reached 16. */
  raised: boolean
}

/** The guaranteed score: if no roll reaches it, the highest roll is raised to it. */
export const GUARANTEED_SCORE = 16

export function rollAbilityScore(rng: Rng = defaultRng): AbilityRoll {
  const dice = Array.from({ length: 4 }, () => rollDie(6, rng))
  const dropped = dice.indexOf(Math.min(...dice))
  const total = dice.reduce((sum, d, i) => (i === dropped ? sum : sum + d), 0)
  return { dice, dropped, total, raised: false }
}

/** Six ability rolls, with the 16 rule applied (the first highest roll is raised if needed). */
export function rollAbilityScores(rng: Rng = defaultRng): AbilityRoll[] {
  const rolls = ABILITIES.map(() => rollAbilityScore(rng))
  const best = Math.max(...rolls.map((r) => r.total))
  if (best < GUARANTEED_SCORE) {
    const i = rolls.findIndex((r) => r.total === best)
    rolls[i] = { ...rolls[i], total: GUARANTEED_SCORE, raised: true }
  }
  return rolls
}

/** "4d6 drop lowest: 6+5+3 (1) = 14", plus "→ 16" when raised. */
export function describeAbilityRoll(r: AbilityRoll): string {
  const kept = r.dice.filter((_, i) => i !== r.dropped)
  const sum = kept.reduce((a, b) => a + b, 0)
  return `4d6 drop lowest: ${kept.join('+')} (dropped ${r.dice[r.dropped]}) = ${sum}${r.raised ? ` → ${GUARANTEED_SCORE} (no roll reached ${GUARANTEED_SCORE})` : ''}`
}

/** What each ability does in this app, in a few words (guidance while arranging scores). */
export const ABILITY_USES: Record<Ability, string> = {
  str: 'melee attacks, carrying capacity, athletics',
  dex: 'ranged attacks, Armor Class, stealth, acrobatics',
  con: 'max HP, resisting poison',
  int: 'arcana, history, investigation',
  wis: 'perception, insight, survival',
  cha: 'persuasion, deception, intimidation',
}

/**
 * A suggested arrangement: the highest rolls go to the class's key abilities (the class JSON's
 * `key_abilities`, via `classKeyAbilities`) in order, the rest follow
 * in ability order. Returns order[i] = index into `rolls` for ABILITIES[i].
 */
export function suggestedOrder(rolls: AbilityRoll[], keyAbilities: readonly Ability[]): number[] {
  const byTotal = rolls.map((_, i) => i).sort((a, b) => rolls[b].total - rolls[a].total)
  const priority = [...keyAbilities, ...ABILITIES.filter((a) => !keyAbilities.includes(a))]
  const order = new Array<number>(ABILITIES.length)
  priority.forEach((a, rank) => (order[ABILITIES.indexOf(a)] = byTotal[rank]))
  return order
}

/** Starting money: 3d6 × 10 gp, returned in cp with the roll. */
export function rollStartingMoney(rng: Rng = defaultRng): { roll: DiceRoll; gp: number; cp: number } {
  const roll = rollDice('3d6', rng)!
  const gp = roll.total * 10
  return { roll, gp, cp: toCopper({ gp }) }
}

/** Level-1 numbers for a class: SH max HP (with the CON modifier), attack bonus, Fray Die. */
export function startingClassStats(cls: ClassDefinition, conMod: number) {
  return {
    maxHp: computeMaxHp(cls, 1, conMod),
    attackBonus: computeAttackBonus(cls, 1),
    frayDie: cls.fray_die,
  }
}

/**
 * A new level-1 character: everything else starts empty (a new character replaces the current one).
 * Current HP starts at max HP.
 */
export function buildNewCharacter(o: {
  cls: ClassDefinition
  scores: Record<Ability, number>
  moneyCp: number
  conMod: number
  /** Starting spellbook (Magic User): spell keys. */
  spellbook?: readonly string[]
}): Character {
  return {
    ...createEmptyCharacter(),
    characterClass: o.cls.class_name,
    scores: { ...o.scores },
    xp: xpForLevel(1),
    moneyCp: o.moneyCp,
    currentHp: String(startingClassStats(o.cls, o.conMod).maxHp),
    spellbook: [...(o.spellbook ?? [])],
  }
}

/** Base number of starting spellbook spells; INT mod is added. */
export const STARTING_SPELLS_BASE = 2

/** How many 1st-level spells a new spellbook caster picks: 2 + INT mod, at least 1. 0 for other classes. */
export function startingSpellCount(cls: ClassDefinition | undefined, intMod: number): number {
  if (cls?.spells_known !== 'spellbook') return 0
  return Math.max(1, STARTING_SPELLS_BASE + intMod)
}

/** The 1st-level spells a new spellbook caster may pick from, by name. */
export function startingSpellChoices(cls: ClassDefinition | undefined): ResolvedSpell[] {
  if (cls?.spells_known !== 'spellbook') return []
  return allSpells()
    .filter((s) => classSpellLevel(s, cls) === 1)
    .sort((a, b) => a.name.localeCompare(b.name))
}
