import { defaultRng, rollDie, type Rng } from './dice'
import { hexesWithin, hexKey, type Hex } from './hex'
import { findTerrain } from './terrains'
import { worldHex, type WorldState } from './world'

/**
 * The checks every hex the hero enters rolls (DESIGN_NOTES "Entering a hex"), passed through or not:
 * - **Encounter:** 1d6, on a 1.
 * - **Event:** 1d8 ≤ event threshold → an event, threshold back to 1; otherwise threshold + 1.
 * - **Feature:** the same with its own threshold (land hexes with no feature yet).
 * - **Traveller:** 5 % on land: a charisma check (9 + ⌊T/2⌋) and they reveal a nearby settlement.
 * Both thresholds start at 1 and reset at the start of each wilderness adventure.
 */

export const ENCOUNTER_DIE = 6
export const THRESHOLD_DIE = 8
export const TRAVELLER_CHANCE = 0.05
/** A traveller's settlement appears on an empty known land hex within this many hexes (user). */
export const TRAVELLER_RADIUS = 6

export type HexCheckResult = {
  encounter: boolean
  event: boolean
  feature: boolean
  traveller: boolean
  eventThreshold: number
  featureThreshold: number
  log: string[]
}

export function rollHexChecks(world: WorldState, h: Hex, rng: Rng = defaultRng): HexCheckResult {
  const wh = worldHex(world, h)
  const land = !!wh && findTerrain(wh.t)?.setting !== 'water'
  const log: string[] = []
  const enc = rollDie(ENCOUNTER_DIE, rng)
  const encounter = enc === 1

  const ev = rollDie(THRESHOLD_DIE, rng)
  const event = ev <= world.eventThreshold
  const eventThreshold = event ? 1 : world.eventThreshold + 1

  let feature = false
  let featureThreshold = world.featureThreshold
  let featureText = ''
  if (land && !wh?.f) {
    const fr = rollDie(THRESHOLD_DIE, rng)
    feature = fr <= world.featureThreshold
    featureText = `, feature 1d8 (${fr}) vs ${world.featureThreshold}`
    featureThreshold = feature ? 1 : world.featureThreshold + 1
  }
  const traveller = land && rng() < TRAVELLER_CHANCE
  log.push(`Hex checks: encounter 1d6 (${enc}), event 1d8 (${ev}) vs ${world.eventThreshold}${featureText}.`)
  return { encounter, event, feature, traveller, eventThreshold, featureThreshold, log }
}

/** Saves the new thresholds after a hex's checks. */
export const applyThresholds = (world: WorldState, r: Pick<HexCheckResult, 'eventThreshold' | 'featureThreshold'>): WorldState => ({
  ...world,
  eventThreshold: r.eventThreshold,
  featureThreshold: r.featureThreshold,
})

/** Thresholds back to 1 (a new wilderness adventure). */
export const resetThresholds = (world: WorldState): WorldState => ({ ...world, eventThreshold: 1, featureThreshold: 1 })

/** A random empty (no feature) known land hex within TRAVELLER_RADIUS of `h`, or null. */
export function travellerSettlementHex(world: WorldState, h: Hex, rng: Rng = defaultRng): Hex | null {
  const pool = hexesWithin(h, TRAVELLER_RADIUS).filter((x) => {
    const wh = world.hexes[hexKey(x)]
    return !!wh && !wh.f && findTerrain(wh.t)?.setting !== 'water' && !(x.i === h.i && x.j === h.j)
  })
  return pool.length ? pool[Math.floor(rng() * pool.length)] : null
}
