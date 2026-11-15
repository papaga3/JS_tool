import { defaultRng, rollDie, type Rng } from './dice'
import { shDamagePoints } from './healing'
import { describeRoll, DIFFICULTIES, findRoll, resolveRoll, type Difficulty, type RollModifier } from './rolls'
import type { TerrainType } from './terrains'

/**
 * Living off the land (DESIGN_NOTES "Living off the land", "Fishing"): **one attempt a day in total**, free,
 * in a wilderness or water hex (not in a town):
 * - **Forage:** nature roll vs the terrain's forage difficulty → +1 food.
 * - **Hunt:** investigation roll **and** an attack (1d20 + the best weapon's bonus) vs **AC 11**, both at
 *   the terrain's difficulty for the check → +3 food.
 * - **Fish** (water hexes): the higher of nature or animal handling vs the water's fishing difficulty → +2.
 * Out of food: **1d6 hunger damage per day** (SH damage table).
 */

export const FORAGE_FOOD = 1
export const HUNT_FOOD = 3
export const FISH_FOOD = 2
export const HUNT_AC = 11
export const HUNGER_DIE = 6

export type FoodMethod = 'forage' | 'hunt' | 'fish'

/** The forage/fishing difficulty number of a terrain (null if it isn't a world terrain). */
export function forageDc(t: TerrainType): number | null {
  if (!t.world) return null
  return DIFFICULTIES[t.world.forage.toLowerCase() as Difficulty]
}

/** Which methods a terrain allows: water → fish; land → forage and hunt. */
export const foodMethods = (t: TerrainType): FoodMethod[] =>
  t.setting === 'water' ? ['fish'] : t.world ? ['forage', 'hunt'] : []

export type FoodAttempt = { success: boolean; food: number; log: string }

const roll = (key: string, modifiers: readonly RollModifier[], dc: number, rng: Rng) => {
  const def = findRoll(key)
  if (!def) throw new Error(`unknown roll "${key}"`)
  return resolveRoll({ roll: def, modifiers, dc, rng })
}

export function forage(t: TerrainType, natureMods: readonly RollModifier[], rng: Rng = defaultRng): FoodAttempt {
  const dc = forageDc(t) ?? DIFFICULTIES.average
  const r = roll('nature_roll', natureMods, dc, rng)
  return {
    success: !!r.success,
    food: r.success ? FORAGE_FOOD : 0,
    log: `Forage: ${describeRoll(r)}${r.success ? ` → +${FORAGE_FOOD} food.` : ' → nothing found.'}`,
  }
}

export function hunt(
  t: TerrainType,
  investigationMods: readonly RollModifier[],
  attack: { rollKey: string; modifiers: readonly RollModifier[]; name: string } | null,
  rng: Rng = defaultRng,
): FoodAttempt {
  const dc = forageDc(t) ?? DIFFICULTIES.average
  const track = roll('investigation_roll', investigationMods, dc, rng)
  if (!track.success) return { success: false, food: 0, log: `Hunt: ${describeRoll(track)} → no game found.` }
  if (!attack) return { success: false, food: 0, log: `Hunt: ${describeRoll(track)}, but you have no weapon.` }
  const shot = roll(attack.rollKey, attack.modifiers, HUNT_AC, rng)
  return {
    success: !!shot.success,
    food: shot.success ? HUNT_FOOD : 0,
    log: `Hunt: ${describeRoll(track)}; ${attack.name}: ${describeRoll(shot)}${
      shot.success ? ` → +${HUNT_FOOD} food.` : ' → the animal escapes.'
    }`,
  }
}

export function fish(
  t: TerrainType,
  natureMods: readonly RollModifier[],
  animalMods: readonly RollModifier[],
  rng: Rng = defaultRng,
): FoodAttempt {
  const dc = forageDc(t) ?? DIFFICULTIES.average
  const sum = (m: readonly RollModifier[]) => m.reduce((s, x) => s + x.amount, 0)
  const useNature = sum(natureMods) >= sum(animalMods)
  const r = roll(useNature ? 'nature_roll' : 'animal_handling_roll', useNature ? natureMods : animalMods, dc, rng)
  return {
    success: !!r.success,
    food: r.success ? FISH_FOOD : 0,
    log: `Fish: ${describeRoll(r)}${r.success ? ` → +${FISH_FOOD} food.` : ' → no bites.'}`,
  }
}

/** The attack with the highest total bonus (the hunt uses it), or null with no attacks. */
export function bestAttack<T extends { modifiers: readonly RollModifier[] }>(attacks: readonly T[]): T | null {
  let best: T | null = null
  let bestSum = -Infinity
  for (const a of attacks) {
    const s = a.modifiers.reduce((sum, m) => sum + m.amount, 0)
    if (s > bestSum) {
      best = a
      bestSum = s
    }
  }
  return best
}

/** One day of hunger: 1d6 through the SH damage table. */
export function hungerDamage(rng: Rng = defaultRng): { roll: number; points: number; log: string } {
  const r = rollDie(HUNGER_DIE, rng)
  const points = shDamagePoints(r)
  return { roll: r, points, log: `Hunger: 1d6 (${r}) → ${points} damage.` }
}
