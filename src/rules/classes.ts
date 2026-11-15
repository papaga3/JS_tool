import scarletHeroesClassData from '../../classes/ScarletHeroesClass.json'
import type { Ability } from '../character/character'
import { isRollStat, STAT_ABILITY } from './rolls'
import { isTokenPath } from './tokens'

export type ClassDefinition = {
  class_name: string
  /** The hero's token on the battle map: a PNG path under public/assets/. Optional: DEFAULT_HERO_TOKEN otherwise. */
  token?: string
  initial_HP: number
  HP_gain: number
  attack_bonus: number
  attack_bonus_gain: number
  fray_die: string
  armor: string[]
  weapon: string[]
  max_weapon_damage: string
  spell_list: string[]
  /**
   * Which spells the caster can prepare: "all" = every spell on its lists up to the highest spell level
   * it has slots for (Cleric); "spellbook" = only spells in its spellbook (Magic User; not built yet);
   * "none" = doesn't cast.
   */
  spells_known: SpellsKnown
  /**
   * Spells castable per day (BFRPG's class tables): row i = character level i+1, column j = spell
   * level j+1. Empty for classes that don't cast.
   */
  spell_slots: number[][]
  /**
   * The abilities that matter most to the class, most important first (full names, as in rolls.json).
   * Character creation uses them for stat guidance.
   */
  key_abilities: string[]
  special: string[]
}

export const SPELLS_KNOWN = ['all', 'spellbook', 'none'] as const
export type SpellsKnown = (typeof SPELLS_KNOWN)[number]

export const CLASSES: readonly ClassDefinition[] = scarletHeroesClassData as ClassDefinition[]

for (const c of CLASSES) {
  if (!(SPELLS_KNOWN as readonly string[]).includes(c.spells_known))
    throw new Error(`Class "${c.class_name}": spells_known must be one of ${SPELLS_KNOWN.join(', ')}`)
  const bad = c.key_abilities.filter((a) => !isRollStat(a))
  if (bad.length) throw new Error(`Class "${c.class_name}": unknown key_abilities ${bad.join(', ')}`)
  if (c.token !== undefined && !isTokenPath(c.token))
    throw new Error(`Class "${c.class_name}": token must be a PNG path under public/assets/`)
}

/** A class's key abilities as ability keys (`str`…), most important first. */
export function classKeyAbilities(cls: ClassDefinition | undefined): Ability[] {
  return (cls?.key_abilities ?? []).filter(isRollStat).map((a) => STAT_ABILITY[a])
}

export function findClass(className: string): ClassDefinition | undefined {
  return CLASSES.find((c) => c.class_name === className)
}

/**
 * Whether a class's allow-list (its `armor` or `weapon` array) permits an item type:
 * empty → nothing; contains "*" → everything; otherwise only the listed type keys.
 */
export function allowsItemType(allowed: readonly string[], typeKey: string): boolean {
  return allowed.includes('*') || allowed.includes(typeKey)
}

export type ItemKind = 'weapon' | 'armor'

/**
 * Why `cls` can't use an item of `typeKey`, or null if it can.
 * With no class selected there are no restrictions.
 */
export function classRestriction(
  cls: ClassDefinition | undefined,
  kind: ItemKind,
  typeKey: string,
  typeName: string,
): string | null {
  if (!cls) return null
  const allowed = kind === 'weapon' ? cls.weapon : cls.armor
  if (allowsItemType(allowed, typeKey)) return null
  return allowed.length === 0
    ? `Your class (${cls.class_name}) can't use any ${kind === 'weapon' ? 'weapons' : 'armor'}`
    : `Your class (${cls.class_name}) can't use ${typeName}`
}

export const BASE_TRAIT_POINTS = 3
export const EXTRA_TRAIT_POINTS = 3

/** Gains apply from level 2 onward, so a level-1 hero has the class's initial values. */
const levelsGained = (level: number) => Math.max(0, level - 1)

/** max HP = initial_HP + HP_gain × (level − 1) + CON modifier */
export function computeMaxHp(cls: ClassDefinition, level: number, conMod: number): number {
  return cls.initial_HP + cls.HP_gain * levelsGained(level) + conMod
}

/** attack bonus = floor(attack_bonus + attack_bonus_gain × (level − 1)) */
export function computeAttackBonus(cls: ClassDefinition, level: number): number {
  // The epsilon absorbs floating-point error (e.g. 0.1 + 0.2), not deliberate fractions.
  return Math.floor(cls.attack_bonus + cls.attack_bonus_gain * levelsGained(level) + 1e-9)
}

/** Trait points gained at each level past the first. */
export const TRAIT_POINTS_PER_LEVEL = 1

/** Trait points = 3 (+3 with extra_trait_point) + 1 per level past the first. */
export function computeTraitPoints(cls: ClassDefinition | undefined, level = 1): number {
  return (
    BASE_TRAIT_POINTS +
    (cls?.special.includes('extra_trait_point') ? EXTRA_TRAIT_POINTS : 0) +
    TRAIT_POINTS_PER_LEVEL * levelsGained(level)
  )
}

/** "extra_trait_point" -> "Extra Trait Point" */
export function formatSpecial(special: string): string {
  return special
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

/** The spell levels BFRPG uses (1–6). */
export const SPELL_LEVEL_COUNT = 6

/**
 * Spells per day for each spell level 1–6 at a character level. All zeros for classes that don't
 * cast (or no class). Levels past the end of the table use its last row.
 */
export function spellSlots(cls: ClassDefinition | undefined, level: number): number[] {
  const table = cls?.spell_slots ?? []
  if (!table.length || level < 1) return Array<number>(SPELL_LEVEL_COUNT).fill(0)
  const row = table[Math.min(level, table.length) - 1]
  return Array.from({ length: SPELL_LEVEL_COUNT }, (_, i) => row[i] ?? 0)
}
