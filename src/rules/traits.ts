import { getItemCatalog } from '../data/catalogRegistry'
import { CLASSES, type ClassDefinition } from './classes'
import { diceMax, parseDice } from './damage'
import { findRoll, type RollModifier } from './rolls'
import { defaultRng, rollDice, type DiceRoll, type Rng } from './dice'
import { formatMoney } from './money'

/** A bonus entry such as { "capacity": 20 }: stat key -> amount. */
export type StatBonus = Record<string, number>

/**
 * A trait as written in traits/*.json. Each entry of `per_level_bonus` / `one_time_bonus` is one of:
 * - `{ "<stat>": number }`, e.g. `{ "capacity": 20 }`
 * - `{ "roll_bonus": { "bonus_value": 1, "roll_type": ["religion_roll", …] } }` (keys from rolls.json)
 * - `{ "max_weapon_damage": "1d8" }` (or "none"): raises the class's weapon damage cap
 * - `{ "money": { "dice": "1d4", "cp_per_point": 1000, "reason": "…" } }` (one-time only): money rolled
 *   and paid once, the first time the character takes the trait
 */
export type TraitEntry = {
  key: string
  name: string
  /** "generic" (any class may take it) or a class name (a background trait only that class may take). */
  class?: string
  bonus?: {
    per_level_bonus?: Record<string, unknown>[]
    one_time_bonus?: Record<string, unknown>[]
  }
}

/** What one part of a trait (per level, or one time) gives. */
export type TraitBonuses = {
  stats: StatBonus
  /** Roll key -> bonus. */
  rolls: Record<string, number>
  /** Weapon damage cap this trait grants ("1d8", "none"), or null. */
  maxWeaponDamage: string | null
  /** Money paid once when the trait is first taken (one-time bonuses only), or null. */
  money: TraitMoney | null
}

/** Money a trait pays once: `dice` × `cpPerPoint` cp (e.g. 1d4 × 1000 cp = 1d4 × 10 gp). */
export type TraitMoney = { dice: string; cpPerPoint: number; reason: string }

/** A trait checked and normalized at load (`resolveTrait`). */
export type TraitDefinition = {
  key: string
  name: string
  /** GENERIC_TRAIT_CLASS, or the exact `class_name` of the class it belongs to. */
  class: string
  /** Multiplied by the trait's level. */
  perLevel: TraitBonuses
  /** Applied once, at level ≥ 1. */
  oneTime: TraitBonuses
}

/** A trait the character has, and how many trait points are in it. */
export type TakenTrait = { key: string; level: number }

/** The `class` value of a trait any class may take. */
export const GENERIC_TRAIT_CLASS = 'generic'

/** "Magic User", "magic_user", "magic user" all compare equal. */
const normalizeClassName = (s: string) => s.trim().toLowerCase().replace(/[\s_-]+/g, '_')

const isValidDamageCap = (s: string) => s.trim().toLowerCase() === 'none' || parseDice(s) !== null

function resolveBonuses(
  entries: Record<string, unknown>[] | undefined,
  where: string,
  oneTime: boolean,
): TraitBonuses {
  const out: TraitBonuses = { stats: {}, rolls: {}, maxWeaponDamage: null, money: null }
  for (const entry of entries ?? []) {
    for (const [k, v] of Object.entries(entry)) {
      if (k === 'roll_bonus') {
        const rb = v as { bonus_value?: unknown; roll_type?: unknown }
        if (typeof rb?.bonus_value !== 'number' || !Array.isArray(rb.roll_type) || !rb.roll_type.length) {
          throw new Error(`${where}: roll_bonus needs a numeric bonus_value and a non-empty roll_type list`)
        }
        for (const roll of rb.roll_type) {
          if (typeof roll !== 'string' || !findRoll(roll)) {
            throw new Error(`${where}: unknown roll type "${String(roll)}" (see src/rules/rolls.json)`)
          }
          out.rolls[roll] = (out.rolls[roll] ?? 0) + rb.bonus_value
        }
      } else if (k === 'max_weapon_damage') {
        if (typeof v !== 'string' || !isValidDamageCap(v)) {
          throw new Error(`${where}: max_weapon_damage must be dice like "1d8" or "none"`)
        }
        out.maxWeaponDamage = v.trim()
      } else if (k === 'money') {
        const m = v as { dice?: unknown; cp_per_point?: unknown; reason?: unknown }
        if (!oneTime) throw new Error(`${where}: money only works in one_time_bonus`)
        if (typeof m?.dice !== 'string' || !parseDice(m.dice)) {
          throw new Error(`${where}: money needs dice like "1d4"`)
        }
        const cpPerPoint = m.cp_per_point ?? 1
        if (typeof cpPerPoint !== 'number' || !Number.isInteger(cpPerPoint) || cpPerPoint <= 0) {
          throw new Error(`${where}: money cp_per_point must be a whole number of cp above 0`)
        }
        out.money = { dice: m.dice.trim(), cpPerPoint, reason: typeof m.reason === 'string' ? m.reason : '' }
      } else if (typeof v === 'number') {
        out.stats[k] = (out.stats[k] ?? 0) + v
      } else {
        throw new Error(`${where}: bonus "${k}" must be a number`)
      }
    }
  }
  return out
}

/**
 * Checks a trait entry and normalizes it. Throws on an unknown class, an unknown roll type, a bad
 * damage cap or a non-numeric stat. A missing `class` means generic.
 */
export function resolveTrait(
  e: TraitEntry,
  classes: readonly ClassDefinition[] = CLASSES,
): TraitDefinition {
  const where = `trait "${e.key}"`
  const rawClass = e.class ?? GENERIC_TRAIT_CLASS
  let cls = GENERIC_TRAIT_CLASS
  if (normalizeClassName(rawClass) !== GENERIC_TRAIT_CLASS) {
    const match = classes.find((c) => normalizeClassName(c.class_name) === normalizeClassName(rawClass))
    if (!match) {
      throw new Error(
        `${where}: unknown class "${rawClass}" (use "generic" or one of: ${classes.map((c) => c.class_name).join(', ')})`,
      )
    }
    cls = match.class_name
  }
  return {
    key: e.key,
    name: e.name,
    class: cls,
    perLevel: resolveBonuses(e.bonus?.per_level_bonus, where, false),
    oneTime: resolveBonuses(e.bonus?.one_time_bonus, where, true),
  }
}

/** Every trait, from the catalog (loaded at startup through the ItemSource; today traits/*.json). */
export const allTraits = (): readonly TraitDefinition[] => getItemCatalog().traits

/**
 * Default cap on a trait's level (Scarlet Heroes: 3). Each character stores its own
 * `maxTraitLevel`, starting here; some abilities raise it, and it never goes below this.
 */
export const MAX_TRAIT_LEVEL = 3
/** Each trait level costs one trait point. */
export const TRAIT_POINT_COST_PER_LEVEL = 1

export function findTrait(key: string): TraitDefinition | undefined {
  return getItemCatalog().traitIndex.get(key)
}

export const isGenericTrait = (t: TraitDefinition) => t.class === GENERIC_TRAIT_CLASS

/**
 * Whether a character of `className` may take (and benefit from) a trait: generic traits always,
 * background traits only for their class. With no class selected nothing is restricted.
 */
export function traitAllowedFor(t: TraitDefinition, className: string | undefined): boolean {
  return !className || isGenericTrait(t) || t.class === className
}

/** "Generic" or "Cleric background". */
export const traitKindLabel = (t: TraitDefinition) =>
  isGenericTrait(t) ? 'Generic' : `${t.class} background`

/** The character's traits that currently count (known, and allowed for the class). */
function activeTraits(taken: readonly TakenTrait[], className: string | undefined) {
  return taken.flatMap((t) => {
    const def = findTrait(t.key)
    return def && t.level >= 1 && traitAllowedFor(def, className) ? [{ def, level: t.level }] : []
  })
}

/** Bonus a single trait at `level` gives to `stat`. */
export function traitStatBonus(trait: TraitDefinition, level: number, stat: string): number {
  if (level < 1) return 0
  return (trait.oneTime.stats[stat] ?? 0) + (trait.perLevel.stats[stat] ?? 0) * level
}

/** Bonus a single trait at `level` gives to a roll (rolls.json key). */
export function traitRollBonus(trait: TraitDefinition, level: number, rollKey: string): number {
  if (level < 1) return 0
  return (trait.oneTime.rolls[rollKey] ?? 0) + (trait.perLevel.rolls[rollKey] ?? 0) * level
}

/**
 * Total bonus to `stat` from the character's traits. Traits of another class than `className`
 * give nothing (they stay taken, flagged in the trait list).
 */
export function totalTraitBonus(
  taken: readonly TakenTrait[],
  stat: string,
  className?: string,
): number {
  return activeTraits(taken, className).reduce((sum, t) => sum + traitStatBonus(t.def, t.level, stat), 0)
}

/**
 * Trait modifiers for a roll, one per trait, for the roll log. Bonuses from different traits stack.
 * Add them to the roll's other modifiers (heroRollModifiers, weaponAttackModifiers, specialists).
 */
export function traitRollModifiers(
  taken: readonly TakenTrait[],
  rollKey: string,
  className?: string,
): RollModifier[] {
  return activeTraits(taken, className)
    .map((t) => ({ source: t.def.name, amount: traitRollBonus(t.def, t.level, rollKey) }))
    .filter((m) => m.amount !== 0)
}

export const totalTraitRollBonus = (taken: readonly TakenTrait[], rollKey: string, className?: string) =>
  traitRollModifiers(taken, rollKey, className).reduce((sum, m) => sum + m.amount, 0)

/** Weapon damage cap a trait grants (from either part), or null. */
const traitDamageCap = (t: TraitDefinition) => t.oneTime.maxWeaponDamage ?? t.perLevel.maxWeaponDamage

/** The more generous of two damage caps ("none" beats any dice; otherwise the higher maximum). */
function looserCap(a: string, b: string): string {
  if (a.toLowerCase() === 'none') return a
  if (b.toLowerCase() === 'none') return b
  const da = parseDice(a)
  const db = parseDice(b)
  if (!da) return a // unparseable already means no cap
  if (!db) return b
  return diceMax(db) > diceMax(da) ? b : a
}

/**
 * The class as the character plays it: traits may raise its `max_weapon_damage` (e.g. a templar
 * Cleric deals up to 1d8). A trait never lowers the cap. Pass this to anything that reads the cap.
 */
export function classWithTraits(
  cls: ClassDefinition | undefined,
  taken: readonly TakenTrait[],
): ClassDefinition | undefined {
  if (!cls) return cls
  let cap = cls.max_weapon_damage
  for (const t of activeTraits(taken, cls.class_name)) {
    const granted = traitDamageCap(t.def)
    if (granted) cap = looserCap(cap, granted)
  }
  return cap === cls.max_weapon_damage ? cls : { ...cls, max_weapon_damage: cap }
}

/** "1d4 × 10 gp" */
export const describeTraitMoney = (m: TraitMoney) =>
  m.cpPerPoint === 1 ? `${m.dice} cp` : `${m.dice} × ${formatMoney(m.cpPerPoint)}`

export type TraitMoneyGrant = { key: string; roll: DiceRoll; cp: number; log: string }

/**
 * Money owed for traits newly added in `next` (not in `prev`) that pay money and haven't paid this
 * character before (`paid` = trait keys already paid). Each is rolled now. Pay once per character:
 * add the grants' keys to `paid`, so removing and re-adding a trait pays nothing.
 */
export function traitMoneyGrants(
  prev: readonly TakenTrait[],
  next: readonly TakenTrait[],
  paid: readonly string[],
  rng: Rng = defaultRng,
): TraitMoneyGrant[] {
  const before = new Set(prev.map((t) => t.key))
  return next.flatMap((t) => {
    if (before.has(t.key) || paid.includes(t.key)) return []
    const def = findTrait(t.key)
    const money = def?.oneTime.money
    if (!def || !money) return []
    const roll = rollDice(money.dice, rng)
    if (!roll) return []
    const cp = Math.max(0, roll.total) * money.cpPerPoint
    const why = money.reason ? ` (${money.reason})` : ''
    return [
      {
        key: t.key,
        roll,
        cp,
        log: `${def.name}${why}: ${describeTraitMoney(money)}, rolled ${roll.rolls.join('+')} = ${roll.total} → +${formatMoney(cp)}`,
      },
    ]
  })
}

export function spentTraitPoints(taken: readonly TakenTrait[]): number {
  return taken.reduce((sum, t) => sum + t.level * TRAIT_POINT_COST_PER_LEVEL, 0)
}

/** Stat key -> how to describe a bonus to it, e.g. capacity 20 -> "+20 lb capacity". */
const STAT_LABELS: Record<string, (n: number) => string> = {
  capacity: (n) => `${n >= 0 ? '+' : ''}${n} lb capacity`,
}

/** e.g. ('capacity', 20) -> "+20 lb capacity". Shared by traits and specialists. */
export function describeStatBonus(stat: string, n: number): string {
  return STAT_LABELS[stat]?.(n) ?? `${n >= 0 ? '+' : ''}${n} ${stat}`
}

/**
 * Human-readable summary of everything a trait gives at `level`, e.g.
 * "+1 religion roll, +1 intimidation roll" or "+2 melee attack roll, weapon damage up to 1d8".
 */
export function describeTraitBonuses(trait: TraitDefinition, level: number): string {
  const stats = new Set([...Object.keys(trait.perLevel.stats), ...Object.keys(trait.oneTime.stats)])
  const rolls = new Set([...Object.keys(trait.perLevel.rolls), ...Object.keys(trait.oneTime.rolls)])
  const parts = [
    ...[...stats].map((s) => {
      const n = traitStatBonus(trait, level, s)
      return n === 0 ? '' : describeStatBonus(s, n)
    }),
    ...[...rolls].map((r) => {
      const n = traitRollBonus(trait, level, r)
      return n === 0 ? '' : `${n >= 0 ? '+' : ''}${n} ${findRoll(r)?.name ?? r}`
    }),
  ]
  const money = trait.oneTime.money
  if (money && level >= 1) {
    parts.push(`once: ${describeTraitMoney(money)}${money.reason ? ` (${money.reason})` : ''}`)
  }
  const cap = traitDamageCap(trait)
  if (cap && level >= 1) parts.push(cap.toLowerCase() === 'none' ? 'no weapon damage cap' : `weapon damage up to ${cap}`)
  return parts.filter(Boolean).join(', ')
}
