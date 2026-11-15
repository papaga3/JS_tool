import { findGear, type OwnedGear } from './gear'
import type { ActiveService } from './services'
import type { Vessel } from './travel'
import { halfSpeedPercent, shipCondition, shipStateOf } from './shipState'

/**
 * Ships on the world map (DESIGN_NOTES "Water hexes", "Ships"). Water hexes can only be crossed with an
 * owned ship item or an active ship passage (a caravel, +100 % speed). Small boats are freshwater only.
 */

export const SHIP_PASSAGE_KEY = 'ship_passage'
/** Ship passage sails at +100 % (user). */
export const PASSAGE_SPEED = 100
/** BFRPG miles per day that count as one day on foot (user: 18 miles). */
export const MILES_PER_FOOT_DAY = 18

/** Speed % from BFRPG miles/day: (miles ÷ 18 − 1) × 100 (sailboat 36 → +100). */
export const shipSpeedPercent = (milesPerDay: number): number => Math.round((milesPerDay / MILES_PER_FOOT_DAY - 1) * 100)

export const hasShipPassage = (services: readonly ActiveService[]): boolean =>
  services.some((s) => s.key === SHIP_PASSAGE_KEY)

/** Owned ship items (gear of type "ship"), with their vessel stats. */
export function ownedVessels(owned: readonly OwnedGear[]): { gear: OwnedGear; vessel: Vessel }[] {
  const out: { gear: OwnedGear; vessel: Vessel }[] = []
  for (const g of owned) {
    const item = findGear(g.key)
    if (!item?.ship) continue
    // A damaged hull (damage ≥ HP) halves the speed; a sunk ship is gone (BFRPG).
    const condition = shipCondition(shipStateOf(g).hullDamage, item.ship.hullHp)
    if (condition === 'sunk') continue
    const speed = shipSpeedPercent(item.ship.milesPerDay)
    out.push({
      gear: g,
      vessel: { name: item.name, speed: condition === 'half_speed' ? halfSpeedPercent(speed) : speed, seaGoing: item.ship.seaGoing },
    })
  }
  return out
}

/** The owned ship the hero sails (the best owned vessel), or null. */
export function shipInUse(owned: readonly OwnedGear[]): OwnedGear | null {
  const list = ownedVessels(owned).sort((a, b) => Number(b.vessel.seaGoing) - Number(a.vessel.seaGoing) || b.vessel.speed - a.vessel.speed)
  return list[0]?.gear ?? null
}

/** The best vessel available: sea-going first, then the fastest; ship passage counts as a sea-going ship. */
export function bestVessel(owned: readonly OwnedGear[], services: readonly ActiveService[]): Vessel | null {
  const all = ownedVessels(owned).map((v) => v.vessel)
  if (hasShipPassage(services)) all.push({ name: 'Ship passage', speed: PASSAGE_SPEED, seaGoing: true })
  if (!all.length) return null
  return all.sort((a, b) => Number(b.seaGoing) - Number(a.seaGoing) || b.speed - a.speed)[0]
}
