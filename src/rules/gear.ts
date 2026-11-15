import { getItemCatalog } from '../data/catalogRegistry'

/**
 * Gear and commodities (from the item catalog; today items/gear_and_commodity/*.json).
 *
 * Every gear entry names a `type`, and **each type has its own game rules**, defined in GEAR_TYPES
 * below (what fields it needs and what it does). Add a new kind of gear by adding a type here.
 */

/** As authored. Type-specific fields (e.g. `hold`) are checked by the type's rules. */
export type GearEntry = {
  key: string
  name: string
  /** A key of GEAR_TYPES, e.g. "container". */
  type: string
  /** Cost in cp. */
  cost: number
  /** Lb. Optional: some types derive it (containers), otherwise 0. */
  weight?: number
  /** Container: lb it can hold. */
  hold?: number
  /** Mount: lb of carrying capacity it adds. */
  capacity?: number
  /** Mount: overworld travel speed in % (100 → +100%). A base value, like armor AC. */
  speed?: number
  /** Navigation: % added on top of the speed, like a shield's bonus AC. Stacks. */
  bonus_speed?: number
  /** Ship (BFRPG Water Transportation): miles per day, whether it can sail the sea, cargo, hull. */
  miles_per_day?: number
  sea_going?: boolean
  cargo_tons?: number
  hardness?: number
  hull_hp?: number
  crew?: number
}

/** A ship's stats (BFRPG vehicles; DESIGN_NOTES "Ships"). */
export type ShipStats = {
  milesPerDay: number
  /** Small boats (canoe, raft, rowboat, riverboat) are freshwater only. */
  seaGoing: boolean
  cargoTons: number
  hardness: number
  hullHp: number
  /** Listed crew; repairs count 20 % of it (rounded up, at least 1). */
  crew: number
}

/** What a type's rules work out for an item. */
export type GearStats = {
  weight: number
  /** Lb of capacity added while owned (stacks across items). */
  capacityBonus: number
  /** Container: lb it holds; 0 for other types. */
  hold: number
  /**
   * Mount: travel speed in %; null for other types. A base value like armor AC: it doesn't stack,
   * and the slowest owned mount sets it.
   */
  speed: number | null
  /** Travel speed % added on top of `speed` (navigation gear); stacks. 0 for other types. */
  bonusSpeed: number
  /** Ships only. */
  ship: ShipStats | null
}

type GearTypeRule = {
  /** Shown in the shop's type filter and info window. */
  name: string
  /** One-line summary of the type's rule, shown in the shop. */
  rule: string
  /** Validates the entry's type-specific fields and derives its stats. Throws on bad data. */
  resolve: (entry: GearEntry) => GearStats
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** A required non-negative (or, with `positive`, > 0) number field, or throw naming the item. */
function requireNumber(e: GearEntry, field: keyof GearEntry, what: string, positive = false): number {
  const v = e[field]
  if (typeof v !== 'number' || !Number.isFinite(v) || (positive ? v <= 0 : v < 0)) {
    throw new Error(`gear "${e.key}": a ${e.type} needs "${field}" (${what}, ${positive ? '> 0' : '≥ 0'})`)
  }
  return v
}

/**
 * Containers (house rule): weight = 0.05 × hold (unless `weight` is set), and capacity
 * bonus = 0.5 × hold while owned. A backpack (hold 40) weighs 2 lb and adds 20 lb. They stack.
 */
export const CONTAINER_WEIGHT_PER_HOLD = 0.05
export const CONTAINER_CAPACITY_PER_HOLD = 0.5

export const GEAR_TYPES = {
  container: {
    name: 'Container',
    rule: 'Containers weigh 5% of what they hold and add half of it to your capacity. They stack.',
    resolve: (e) => {
      const hold = requireNumber(e, 'hold', 'lb', true)
      return {
        hold,
        weight: round2(e.weight ?? hold * CONTAINER_WEIGHT_PER_HOLD),
        capacityBonus: round2(hold * CONTAINER_CAPACITY_PER_HOLD),
        speed: null,
        bonusSpeed: 0,
        ship: null,
      }
    },
  },
  /**
   * Mounts and draft animals (and what they pull): add `capacity` lb to carrying capacity (stacks) and
   * set the base overworld travel `speed` % (doesn't stack: the slowest mount counts, since the party
   * moves at the pace of its slowest animal or wagon). They aren't carried,
   * so they weigh 0 unless `weight` is set.
   */
  mount: {
    name: 'Mount',
    rule: 'Mounts add carrying capacity (stacks) and set your travel speed (the slowest one sets your pace).',
    resolve: (e) => ({
      hold: 0,
      weight: round2(e.weight ?? 0),
      capacityBonus: requireNumber(e, 'capacity', 'lb'),
      speed: requireNumber(e, 'speed', '%'),
      bonusSpeed: 0,
      ship: null,
    }),
  },
  /** Navigation gear (compass, map): `bonus_speed` % added on top of the mount speed. Stacks. */
  navigation: {
    name: 'Navigation',
    rule: 'Navigation gear adds bonus travel speed on top of your mount speed. Bonuses stack.',
    resolve: (e) => ({
      hold: 0,
      weight: round2(e.weight ?? 0),
      capacityBonus: 0,
      speed: null,
      bonusSpeed: requireNumber(e, 'bonus_speed', '%'),
      ship: null,
    }),
  },
  /**
   * Ships (BFRPG Water Transportation, user 2026-11-15): needed to cross water hexes on the world map. No
   * crew needed; they weigh 0 for the hero and carry their own inventory (cargo).
   */
  ship: {
    name: 'Ship',
    rule: 'Ships cross water on the world map (small boats: rivers and lakes only) and carry their own cargo.',
    resolve: (e) => {
      if (typeof e.sea_going !== 'boolean') throw new Error(`gear "${e.key}": a ship needs "sea_going" (true/false)`)
      return {
        hold: 0,
        weight: 0,
        capacityBonus: 0,
        speed: null,
        bonusSpeed: 0,
        ship: {
          milesPerDay: requireNumber(e, 'miles_per_day', 'miles', true),
          seaGoing: e.sea_going,
          cargoTons: requireNumber(e, 'cargo_tons', 'tons'),
          hardness: requireNumber(e, 'hardness', 'points'),
          hullHp: requireNumber(e, 'hull_hp', 'HP', true),
          crew: requireNumber(e, 'crew', 'sailors', true),
        },
      }
    },
  },
} as const satisfies Record<string, GearTypeRule>

export type GearTypeKey = keyof typeof GEAR_TYPES

export const isGearType = (t: string): t is GearTypeKey => Object.hasOwn(GEAR_TYPES, t)

/** For the shop's type filter. */
export const GEAR_TYPE_OPTIONS: readonly { key: GearTypeKey; name: string }[] = (
  Object.keys(GEAR_TYPES) as GearTypeKey[]
).map((key) => ({ key, name: GEAR_TYPES[key].name }))

export type ResolvedGear = GearStats & {
  key: string
  name: string
  cost: number
  type: GearTypeKey
  typeName: string
}

/** Applies the entry's type rules. Null if the type is unknown; throws on invalid fields. */
export function resolveGear(entry: GearEntry): ResolvedGear | null {
  if (!isGearType(entry.type)) return null
  if (typeof entry.cost !== 'number' || !Number.isFinite(entry.cost) || entry.cost < 0) {
    throw new Error(`gear "${entry.key}": cost must be a non-negative number`)
  }
  const rule: GearTypeRule = GEAR_TYPES[entry.type]
  return {
    key: entry.key,
    name: entry.name,
    cost: entry.cost,
    type: entry.type,
    typeName: rule.name,
    ...rule.resolve(entry),
  }
}

/** The rule summary for a gear type, e.g. for the info window. */
export const gearTypeRule = (type: GearTypeKey): string => GEAR_TYPES[type].rule

export const allGear = (): readonly ResolvedGear[] => getItemCatalog().gear
export const findGear = (key: string): ResolvedGear | undefined => getItemCatalog().gearIndex.get(key)

/**
 * A gear item the hero owns. `id` tells apart two of the same item. Ships also keep their hull damage, cargo
 * lost and hold here (`ship`; see shipState.ts).
 */
export type OwnedGear = {
  id: string
  key: string
  ship?: {
    hullDamage: number
    cargoLossPct: number
    hold: { food: { key: string; count: number }[]; gear: OwnedGear[]; potions: { id: string; key: string }[]; moneyCp: number }
  }
}

/** Total weight (lb) of owned gear. */
export function gearWeightLb(owned: readonly OwnedGear[]): number {
  return round2(owned.reduce((sum, g) => sum + (findGear(g.key)?.weight ?? 0), 0))
}

/** Total capacity (lb) added by owned gear (containers and mounts stack). */
export function gearCapacityBonusLb(owned: readonly OwnedGear[]): number {
  return round2(owned.reduce((sum, g) => sum + (findGear(g.key)?.capacityBonus ?? 0), 0))
}

export type TravelSpeed = {
  /** From the slowest owned mount (you escort your wagon); 0 with no mount. */
  base: number
  /** Sum of navigation bonuses (stacks). */
  bonus: number
  /** base + bonus, in % added to overworld travel speed. */
  total: number
}

/**
 * Overworld travel speed (%), like AC: the base comes from the **slowest** owned mount (a replaced
 * value, like armor AC; user decision: "you have to escort your wagon"), and bonus speed from
 * navigation gear is added on top and stacks (like a shield's bonus AC).
 */
export function travelSpeed(owned: readonly OwnedGear[]): TravelSpeed {
  let slowest: number | null = null
  let bonus = 0
  for (const o of owned) {
    const g = findGear(o.key)
    if (!g) continue
    if (g.speed !== null) slowest = slowest === null ? g.speed : Math.min(slowest, g.speed)
    bonus += g.bonusSpeed
  }
  const base = slowest ?? 0
  return { base, bonus, total: base + bonus }
}
