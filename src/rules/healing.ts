import { defaultRng, rollDice, type DiceRoll, type Rng } from './dice'

/**
 * Scarlet Heroes damage table: a rolled value → points.
 *   1 or less → 0, 2–5 → 1, 6–9 → 2, 10+ → 4
 */
export function shDamagePoints(value: number): number {
  if (value <= 1) return 0
  if (value <= 5) return 1
  if (value <= 9) return 2
  return 4
}

export type HealingResult = {
  roll: DiceRoll
  /** HP restored after the damage-table lookup. */
  healed: number
}

/**
 * Healing (user decision): roll the dice and read the **total** through the SH damage table.
 * A potion of healing rolls 1d6+1: 2–5 heals 1 HP, 6–7 heals 2 HP.
 */
export function rollHealing(dice: string, rng: Rng = defaultRng): HealingResult {
  const roll = rollDice(dice, rng)
  if (!roll) throw new Error(`Can't roll healing dice "${dice}"`)
  return { roll, healed: shDamagePoints(roll.total) }
}

/** New HP after healing, never above max (if max is known). */
export function applyHealing(currentHp: number, healed: number, maxHp: number | null): number {
  const raised = currentHp + healed
  return maxHp === null ? raised : Math.min(raised, Math.max(maxHp, currentHp))
}
