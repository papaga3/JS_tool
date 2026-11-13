import { getItemCatalog } from '../data/catalogRegistry'
import { findRoll, type RollModifier } from './rolls'
import { describeStatBonus, type StatBonus } from './traits'

/**
 * Specialists (from the item catalog; today items/specialist/*.json, user-authored): NPCs hired by the day who don't fight.
 * - `roll_bonus` is added to rolls whose key is in `roll_type`.
 * - `special` entries of the form { "bonus_stat": { "capacity": 20 } } give stat bonuses.
 *
 * Stacking:
 * - Stat bonuses stack: two porters carry +40 lb.
 * - Roll bonuses don't: only the best specialist bonus applies to a given roll (like 5e "help").
 */
export type SpecialistSpecial = { bonus_stat?: StatBonus }

export type SpecialistDefinition = {
  key: string
  name: string
  /** Wage per day, in copper pieces. */
  cost_per_day: number
  roll_bonus: number
  /** Roll keys from src/rules/rolls.json. */
  roll_type: string[]
  special: SpecialistSpecial[]
}

/** Every specialist, from the item catalog. */
export const allSpecialists = (): readonly SpecialistDefinition[] => getItemCatalog().specialists

export function findSpecialist(key: string): SpecialistDefinition | undefined {
  return getItemCatalog().specialistIndex.get(key)
}

/** A specialist the hero currently employs. `id` tells apart two hires of the same kind. */
export type HiredSpecialist = { id: string; key: string }

/** Roll keys in specialist.json that rolls.json doesn't define (data mistakes). */
export function unknownRollTypes(
  specialists: readonly SpecialistDefinition[] = allSpecialists(),
): string[] {
  return [...new Set(specialists.flatMap((s) => s.roll_type))].filter((k) => !findRoll(k))
}

/** Stat bonus one specialist gives, e.g. a porter's capacity → 20. */
export function specialistStatBonus(s: SpecialistDefinition, stat: string): number {
  return s.special.reduce((sum, sp) => sum + (sp.bonus_stat?.[stat] ?? 0), 0)
}

/** Total stat bonus from everyone hired (stacks). */
export function totalSpecialistStatBonus(hired: readonly HiredSpecialist[], stat: string): number {
  return hired.reduce((sum, h) => {
    const def = findSpecialist(h.key)
    return def ? sum + specialistStatBonus(def, stat) : sum
  }, 0)
}

/**
 * The specialist modifier for a roll: the single best bonus among hired specialists who help with
 * it, or null if none do.
 */
export function specialistRollModifier(
  hired: readonly HiredSpecialist[],
  rollKey: string,
): RollModifier | null {
  let best: RollModifier | null = null
  for (const h of hired) {
    const def = findSpecialist(h.key)
    if (!def || def.roll_bonus === 0 || !def.roll_type.includes(rollKey)) continue
    if (!best || def.roll_bonus > best.amount) best = { source: def.name, amount: def.roll_bonus }
  }
  return best
}

/** Display names of the rolls a specialist helps with, e.g. ["survival roll", "medicine roll"]. */
export function specialistRollNames(s: SpecialistDefinition): string[] {
  return s.roll_type.map((k) => findRoll(k)?.name ?? k)
}

/** Human-readable stat bonuses, e.g. ["+20 lb capacity"]. */
export function describeSpecialistStats(s: SpecialistDefinition): string[] {
  const stats = new Set(s.special.flatMap((sp) => Object.keys(sp.bonus_stat ?? {})))
  return [...stats].map((stat) => describeStatBonus(stat, specialistStatBonus(s, stat)))
}

/** One-line summary of what a specialist does, e.g. "+2 to survival, perception rolls". */
export function describeSpecialist(s: SpecialistDefinition): string {
  const parts: string[] = []
  if (s.roll_bonus && s.roll_type.length) {
    const names = specialistRollNames(s).map((n) => n.replace(/ roll$/, ''))
    parts.push(`${s.roll_bonus > 0 ? '+' : ''}${s.roll_bonus} to ${names.join(', ')} rolls`)
  }
  parts.push(...describeSpecialistStats(s))
  return parts.join('; ')
}
