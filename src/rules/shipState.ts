import { defaultRng, rollDie, type Rng } from './dice'
import { foodWeightLb, type OwnedFood } from './food'
import { gearWeightLb, type OwnedGear } from './gear'
import { coinWeightLb } from './money'
import { potionWeightLb, type OwnedPotion } from './potions'

/**
 * A ship's condition and hold (DESIGN_NOTES "Ships", "Hull damage", "Repairs", "Ship inventory"):
 * - Hull damage = raw dice − Hardness (not the SH table). Damage ≥ HP: half speed; ≥ 2 × HP: it sinks (BFRPG).
 * - Field repair: crew (20 % of the listed crew, rounded up, at least 1) × 8 hours × 1d4 HP a day, up to 90 %
 *   of max HP. Full repair (coastal city only): 1,500 cp per HP, 20 HP a day, back to full.
 * - Owned ships carry their own inventory (cargo: 2,000 lb a ton, less any cargo lost to events).
 * - Ship passage is a fresh caravel each time and has no hold.
 */

export const LB_PER_TON = 2000
export const REPAIR_CREW_SHARE = 0.2
export const REPAIR_HOURS_PER_DAY = 8
export const FIELD_REPAIR_CAP = 0.9
export const FULL_REPAIR_CP_PER_HP = 1500
export const FULL_REPAIR_HP_PER_DAY = 20

/** What an owned ship holds (moved there by the hero while aboard or docked). */
export type ShipHold = { food: OwnedFood[]; gear: OwnedGear[]; potions: OwnedPotion[]; moneyCp: number }
export const EMPTY_HOLD: ShipHold = { food: [], gear: [], potions: [], moneyCp: 0 }

/** Per-ship state, kept on the owned ship's gear entry. */
export type ShipState = { hullDamage: number; cargoLossPct: number; hold: ShipHold }
export const FRESH_SHIP: ShipState = { hullDamage: 0, cargoLossPct: 0, hold: EMPTY_HOLD }

/** Hull damage taken from a raw roll: raw − Hardness, never below 0 (user's example: 10 vs 8 → 2). */
export const hullDamageTaken = (raw: number, hardness: number): number => Math.max(0, Math.floor(raw) - hardness)

export type ShipCondition = 'sound' | 'half_speed' | 'sunk'
export function shipCondition(damage: number, hullHp: number): ShipCondition {
  if (damage >= 2 * hullHp) return 'sunk'
  if (damage >= hullHp) return 'half_speed'
  return 'sound'
}

/** Speed % at half speed: half the hexes per day. */
export const halfSpeedPercent = (speed: number): number => Math.round(((1 + speed / 100) / 2 - 1) * 100)

/** Crew counted for repairs: 20 % of the listed crew, rounded up, at least 1 (user / Claude). */
export const repairCrew = (crew: number): number => Math.max(1, Math.ceil(crew * REPAIR_CREW_SHARE))

/** Hull points the hero can't field-repair beyond: repairs reach at most 90 % of max HP. */
export const fieldRepairFloor = (hullHp: number): number => hullHp - Math.floor(hullHp * FIELD_REPAIR_CAP)

/** One day of field repair: crew × 8 × 1d4 HP, down to the 90 % floor. */
export function fieldRepairDay(
  damage: number,
  ship: { crew: number; hullHp: number },
  rng: Rng = defaultRng,
): { damage: number; repaired: number; log: string } {
  const crew = repairCrew(ship.crew)
  const dice = crew * REPAIR_HOURS_PER_DAY
  let total = 0
  for (let n = 0; n < dice; n++) total += rollDie(4, rng)
  const next = Math.max(Math.min(damage, fieldRepairFloor(ship.hullHp)), damage - total)
  return { damage: next, repaired: damage - next, log: `Field repair: ${crew} crew × 8 h × 1d4 = ${total} HP → hull damage ${next}.` }
}

/** A full repair in a coastal city: cost and days. */
export const fullRepair = (damage: number): { costCp: number; days: number } => ({
  costCp: Math.max(0, damage) * FULL_REPAIR_CP_PER_HP,
  days: Math.ceil(Math.max(0, damage) / FULL_REPAIR_HP_PER_DAY),
})

/** Hold capacity (lb): cargo tons × 2,000, less cargo lost to events. */
export const holdCapacityLb = (cargoTons: number, cargoLossPct: number): number =>
  Math.floor(cargoTons * LB_PER_TON * Math.max(0, 1 - cargoLossPct / 100))

export const holdWeightLb = (h: ShipHold): number =>
  Math.round((foodWeightLb(h.food) + gearWeightLb(h.gear) + potionWeightLb(h.potions) + coinWeightLb(h.moneyCp)) * 100) / 100

/** A ship's state from its owned-gear entry (older entries have none). */
export const shipStateOf = (g: OwnedGear & { ship?: Partial<ShipState> }): ShipState => ({
  hullDamage: g.ship?.hullDamage ?? 0,
  cargoLossPct: g.ship?.cargoLossPct ?? 0,
  hold: { ...EMPTY_HOLD, ...(g.ship?.hold ?? {}) },
})
