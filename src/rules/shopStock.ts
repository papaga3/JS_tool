import flags from '../../flags.json'
import { hexNeighbors, type Hex } from './hex'
import type { ResolvedGear } from './gear'
import type { ServiceDefinition } from './services'
import { findTerrain } from './terrains'
import { SHIP_PASSAGE_KEY } from './ships'
import { worldHex, type Feature, type WorldState } from './world'

/**
 * What a place sells (DESIGN_NOTES "Settlements", "Structures"): the Shop is reached from the hex the hero is
 * in, and its stock depends on the place.
 * - Hamlet, road inn: food only.
 * - Village, trade post: food, common gear (no ships), weapons and armor up to 25 gp, riding and draft horses;
 *   no potions, spells, hirelings or services. Sells mundane items.
 * - Town: everything, spell scrolls up to level 3 (sellable spells only). Metropolis: every sellable scroll.
 * - Ships and ship passage: coastal towns and metropolises only. Potions and magic items can only be sold in a
 *   town or metropolis. Selling price: 0.6 × (1 + 0.1 × CHA mod) of the cost, at least 0.4 (everywhere).
 */

export const SHOP_TABS = ['food', 'weapons', 'armors', 'potions', 'scrolls', 'hirelings', 'services', 'gear', 'sell'] as const
export type ShopTab = (typeof SHOP_TABS)[number]

/** Village / trade post: weapons and armor up to this cost (cp; Claude's "basic" limit, user approved). */
export const VILLAGE_ITEM_MAX_CP = 2500
export const VILLAGE_MOUNTS = ['riding_horse', 'draft_horse'] as const

export type ShopStock = {
  /** "Kelford (village)". */
  label: string
  tabs: readonly ShopTab[]
  /** Weapons and armor up to this cost, or null for any. */
  maxItemCp: number | null
  /** Highest scroll level sold (0: none). */
  scrollMaxLevel: number
  /** Coastal town or metropolis: ships and ship passage. */
  coastal: boolean
  /** Village-style gear (no ships, only basic mounts). */
  basicGear: boolean
  /** What the place buys from the hero. */
  buys: 'nothing' | 'mundane' | 'all'
}

const FOOD_ONLY: readonly ShopTab[] = ['food']
const VILLAGE: readonly ShopTab[] = ['food', 'weapons', 'armors', 'gear', 'sell']
const FULL: readonly ShopTab[] = ['food', 'weapons', 'armors', 'potions', 'scrolls', 'hirelings', 'services', 'gear', 'sell']

/** A town on the coast: next to a water hex. */
export const isCoastal = (world: WorldState, h: Hex): boolean =>
  hexNeighbors(h).some((n) => {
    const wh = worldHex(world, n)
    return !!wh && findTerrain(wh.t)?.setting === 'water'
  })

/** The stock of a feature, or null if it has no shop. */
export function shopStockFor(f: Feature, coastal: boolean): ShopStock | null {
  const label = (what: string) => `${f.name} (${what})`
  if (f.type === 'settlement') {
    const size = f.size ?? 'hamlet'
    if (size === 'hamlet')
      return { label: label('hamlet'), tabs: FOOD_ONLY, maxItemCp: null, scrollMaxLevel: 0, coastal: false, basicGear: true, buys: 'nothing' }
    if (size === 'village')
      return { label: label('village'), tabs: VILLAGE, maxItemCp: VILLAGE_ITEM_MAX_CP, scrollMaxLevel: 0, coastal: false, basicGear: true, buys: 'mundane' }
    return {
      label: label(size),
      tabs: FULL,
      maxItemCp: null,
      scrollMaxLevel: size === 'town' ? 3 : 9,
      coastal,
      basicGear: false,
      buys: 'all',
    }
  }
  if (f.sub === 'road_inn')
    return { label: f.name, tabs: FOOD_ONLY, maxItemCp: null, scrollMaxLevel: 0, coastal: false, basicGear: true, buys: 'nothing' }
  if (f.sub === 'trade_post')
    return { label: f.name, tabs: VILLAGE, maxItemCp: VILLAGE_ITEM_MAX_CP, scrollMaxLevel: 0, coastal: false, basicGear: true, buys: 'mundane' }
  return null
}

/** Gear this stock sells: ships only on the coast; villages: no ships, only basic mounts. */
export function stockHasGear(stock: ShopStock, g: ResolvedGear): boolean {
  if (g.type === 'ship') return stock.coastal && !stock.basicGear
  if (g.type === 'mount' && stock.basicGear) return (VILLAGE_MOUNTS as readonly string[]).includes(g.key)
  return true
}

/** Services this stock offers: ship passage only on the coast. */
export const stockHasService = (stock: ShopStock, s: ServiceDefinition): boolean => s.key !== SHIP_PASSAGE_KEY || stock.coastal

/** Selling rate: 0.6 × (1 + 0.1 × CHA mod), at least 0.4 (user). */
export const sellRate = (chaMod: number): number => Math.max(0.4, 0.6 * (1 + 0.1 * chaMod))

/** What the hero gets for an item of this cost (cp, rounded down). */
export const sellPrice = (costCp: number, chaMod: number): number => Math.floor(Math.max(0, costCp) * sellRate(chaMod))

/** Can this place buy this item? Potions and magic items only in a town or metropolis. */
export const stockBuys = (stock: ShopStock, magic: boolean): boolean => stock.buys === 'all' || (stock.buys === 'mundane' && !magic)

/** cp per spell level for a spell scroll in a shop (flags.json `scroll_cost_per_level`; Claude's placeholder). */
export const scrollCostCp = (level: number): number => {
  const per = (flags as Record<string, unknown>).scroll_cost_per_level
  return Math.max(1, level) * (typeof per === 'number' && per > 0 ? per : 10000)
}

/**
 * One of the hero's items a shop could buy (`cost`: its shop cost in cp; `magic`: potions, enchanted items).
 * `price`: a set offer instead of the usual rate (valuables: 25–60 % of their worth by Charisma; valuables.ts).
 */
export type SellableItem = { id: string; name: string; cost: number; magic: boolean; kind: string; price?: number }
