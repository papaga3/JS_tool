import { rollDie, defaultRng, type Rng } from './dice'

/**
 * Cities, where urban adventures happen (user rules, 2026-11-13). Every city the hero has been to is
 * remembered (name and heat), ready for the future world map.
 * - A city starts at its **base heat** (0 by default; some cities start higher).
 * - Heat rises at the DM's discretion (set by hand) when the hero's actions make the locals wary.
 * - **Only after an urban adventure** in a city, roll 1d10: below its heat, the hero must leave.
 *   Urban adventures are then disabled until a completed wilderness adventure reaches another city.
 * - **Heat decays by 1** in every city after an adventure that took place somewhere else (a dungeon,
 *   the wilderness or another city), but never below the city's base heat (Claude's reading of "base").
 */
export type City = {
  id: string
  name: string
  /** Whole number ≥ 0. */
  heat: number
  /** The heat the city started at; decay stops here. */
  baseHeat: number
}

export const STARTING_HEAT = 0
export const HEAT_DIE = 10
/** Heat lost per adventure that happened somewhere else. */
export const HEAT_DECAY = 1

/** Heat is a whole number, never below 0. */
export const clampHeat = (heat: number): number => Math.max(0, Math.floor(heat))

/** What the player enters for a new city: its name and base (starting) heat. */
export type CityInput = { name: string; heat?: number }

export function newCity({ name, heat = STARTING_HEAT }: CityInput, id: string = crypto.randomUUID()): City {
  const base = clampHeat(heat)
  return { id, name: name.trim(), heat: base, baseHeat: base }
}

export function setCityHeat(city: City, heat: number): City {
  const next = clampHeat(heat)
  return next === city.heat ? city : { ...city, heat: next }
}

/** One adventure's worth of decay: heat − 1, but not below the base heat (nor raised if already below). */
export function decayCityHeat(city: City): City {
  if (city.heat <= city.baseHeat) return city
  return { ...city, heat: Math.max(city.baseHeat, city.heat - HEAT_DECAY) }
}

/** The chance (0…1) that the next heat check forces the hero to leave: P(1d10 < heat). */
export function leaveChance(heat: number): number {
  return Math.min(Math.max(clampHeat(heat) - 1, 0), HEAT_DIE) / HEAT_DIE
}

export type HeatCheck = {
  city: string
  heat: number
  roll: number
  mustLeave: boolean
  log: string
}

/** The end-of-urban-adventure heat check: roll 1d10; a result below the heat means the hero must leave. */
export function rollHeatCheck(city: City, rng: Rng = defaultRng): HeatCheck {
  const roll = rollDie(HEAT_DIE, rng)
  const mustLeave = roll < city.heat
  const log =
    `Heat check in ${city.name}: 1d10 = ${roll} vs heat ${city.heat} → ` +
    (mustLeave ? 'the locals have had enough; you must leave the city.' : 'you can stay.')
  return { city: city.name, heat: city.heat, roll, mustLeave, log }
}

/** Case- and space-insensitive name match, so "Karsk" and " karsk " are the same city. */
export const sameCityName = (a: string, b: string): boolean =>
  a.trim().toLowerCase() === b.trim().toLowerCase()
