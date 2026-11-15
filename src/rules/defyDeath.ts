import { defaultRng, rollDie, type Rng } from './dice'
import { shDamagePoints } from './healing'

/**
 * Defy Death (user rules, 2026-11-14; see CLAUDE.md "Defy Death"). The hero may always choose to defy death,
 * e.g. to bypass a check. Roll **one die per hero level**; **each die** goes through the damage table (a d4
 * deals 0–1) and the total is taken from HP. **Survive (HP above 0) → success. Otherwise it fails and HP is
 * set to 1.** Each Defy Death in the same adventure uses a bigger die: d4 → d6 → d8 → d10 → d12 (max). The
 * die resets when the adventure is completed or abandoned.
 */

export const DEFY_DEATH_DICE = [4, 6, 8, 10, 12] as const

/** The die for the next Defy Death, after `used` earlier ones this adventure. */
export const defyDeathDie = (used: number): number =>
  DEFY_DEATH_DICE[Math.min(Math.max(0, used), DEFY_DEATH_DICE.length - 1)]

/** E.g. "3d6" for a level 3 hero on their second Defy Death. */
export const defyDeathDice = (level: number, used: number): string => `${Math.max(1, level)}d${defyDeathDie(used)}`

export type DefyDeathResult = {
  dice: string
  faces: number[]
  /** Damage points: each die through the damage table, summed. */
  damage: number
  success: boolean
  /** HP afterwards: reduced on a success, 1 on a failure. */
  hp: number
  log: string
}

export function rollDefyDeath(level: number, used: number, hp: number, rng: Rng = defaultRng): DefyDeathResult {
  const count = Math.max(1, level)
  const sides = defyDeathDie(used)
  const dice = `${count}d${sides}`
  const faces = Array.from({ length: count }, () => rollDie(sides, rng))
  const damage = faces.reduce((sum, f) => sum + shDamagePoints(f), 0)
  const left = hp - damage
  const success = left > 0
  const after = success ? left : 1
  const log =
    `Defy Death: ${dice} (${faces.join(', ')}) → ${damage} damage; ` +
    (success ? `you survive with ${after} HP: success.` : `that would kill you: it fails, and you are left at 1 HP.`)
  return { dice, faces, damage, success, hp: after, log }
}
