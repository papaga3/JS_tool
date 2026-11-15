import { defaultRng, rollDie, type Rng } from './dice'

/**
 * What investigating a ruin (or exploring a lived-in structure) and exploring a natural feature give
 * (DESIGN_NOTES "Ruins", "Natural features", "Structures"). Each feature can be investigated / explored
 * **once**, and it takes the **whole day**. Treasure is only named here (the treasure system is separate).
 */

export type RuinResult = 'flavor' | 'C1' | 'trap' | 'encounter_H2' | 'two_encounters' | 'encounter_H5' | 'C4'

/** d20 (user approved): 1–7 flavor, 8–11 C1, 12–14 trap, 15–16 encounter + H2, 17–18 two fights, 19 encounter + H5, 20 C4. */
export function ruinResult(d20: number): RuinResult {
  if (d20 <= 7) return 'flavor'
  if (d20 <= 11) return 'C1'
  if (d20 <= 14) return 'trap'
  if (d20 <= 16) return 'encounter_H2'
  if (d20 <= 18) return 'two_encounters'
  if (d20 === 19) return 'encounter_H5'
  return 'C4'
}

export type NaturalResult = 'flavor' | 'food' | 'rest' | 'lookout' | 'hazard' | 'lair' | 'potion' | 'C1'

/** d20 (user approved): 1–6 flavor, 7–9 +Td4 food, 10–11 rest, 12–13 lookout, 14–15 hazard, 16–18 lair, 19 potion (gems at a mineral deposit), 20 C1. */
export function naturalResult(d20: number): NaturalResult {
  if (d20 <= 6) return 'flavor'
  if (d20 <= 9) return 'food'
  if (d20 <= 11) return 'rest'
  if (d20 <= 13) return 'lookout'
  if (d20 <= 15) return 'hazard'
  if (d20 <= 18) return 'lair'
  if (d20 === 19) return 'potion'
  return 'C1'
}

export const rollRuin = (rng: Rng = defaultRng): { d20: number; result: RuinResult } => {
  const d20 = rollDie(20, rng)
  return { d20, result: ruinResult(d20) }
}

export const rollNatural = (rng: Rng = defaultRng): { d20: number; result: NaturalResult } => {
  const d20 = rollDie(20, rng)
  return { d20, result: naturalResult(d20) }
}

/** A lookout reveals terrain this far around the hex (Claude: wider than the usual 15). */
export const LOOKOUT_RADIUS = 25
/** Hoard levels of the ruin "encounter + H" results. */
export const RUIN_HOARDS = { encounter_H2: 2, encounter_H5: 5 } as const
