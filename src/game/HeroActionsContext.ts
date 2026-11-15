import { createContext, useContext } from 'react'
import type { RollModifier } from '../rules/rolls'
import type { FightLoss } from '../rules/challenges'
import type { HeroCombatant } from '../rules/combat'
import type { OwnedFood } from '../rules/food'
import type { Vessel } from '../rules/travel'
import type { ShopStock } from '../rules/shopStock'
import type { ShipState } from '../rules/shipState'
import type { OwnedGear } from '../rules/gear'

/**
 * Actions on the hero that other parts of the app trigger but the character sheet carries out (the
 * character lives in the sheet's state). The sheet registers its handlers; it stays mounted while hidden.
 */
export type HeroActions = {
  /** Ends the day: HP back to max and spell slots readied. Returns a log line. */
  rest: () => string
  /** The hero's modifiers for a roll from rolls.json: ability (SH table), traits, best specialist. */
  rollModifiers: (rollKey: string) => RollModifier[]
  /** Applies a lost fight's HP change (left for dead / captured). Returns a log line, or null if nothing changed. */
  applyFightLoss: (outcome: FightLoss) => string | null
  /** The hero's money, in cp. */
  moneyCp: () => number
  /** Pays this many cp; false (nothing paid) if the hero can't afford it. */
  pay: (cp: number) => boolean
  /** The hero as combat sees them (HP, AC, level, Fray Die, attacks from the weapons tray). */
  combatProfile: () => HeroCombatant
  /** Sets current HP (combat damage). */
  setHp: (hp: number) => void
  /** Food carried (world-map travel). */
  food: () => readonly OwnedFood[]
  /** Adds food items (foraging, hunting, fishing, events). */
  addFood: (key: string, count: number) => void
  /** Eats (or loses) this many days of food; returns the days actually eaten. */
  eatFood: (days: number) => number
  /** Current and max HP (null when unknown, e.g. no class). */
  hp: () => { current: number | null; max: number | null }
  /** Takes this many HP of damage (already through the damage table). Returns a log line. */
  damage: (points: number) => string
  /** Land travel speed %: mount + navigation bonus. */
  travelSpeed: () => number
  /** Travel speed % from status effects (sick −50), on land and water. */
  speedModifier: () => number
  /** The best vessel the hero can use on water (an owned ship or active ship passage), or null. */
  vessel: () => Vessel | null
  /** Removes one owned mount at random (events). Returns a log line; nothing happens without one. */
  loseRandomMount: () => string
  /** Removes one non-magic item at random (gear, plain weapons and armor; not mounts or ships). */
  loseRandomItem: () => string
  /** Why the hero can't learn this spell from a spell master (Magic User, castable level, not known), or null. */
  spellMasterProblem: (spellKey: string) => string | null
  /** Adds a spell to the spellbook (spell master: free). */
  learnSpell: (spellKey: string) => void
  /** Gear the hero carries (ships' holds not included). */
  carriedGear: () => readonly OwnedGear[]
  /** Potions the hero carries. */
  carriedPotions: () => readonly { id: string; key: string }[]
  /** The owned ship the hero sails (best owned vessel) with its stats and state, or null. */
  ship: () => ShipView | null
  /** Changes an owned ship's state (hull damage, cargo lost, hold). */
  updateShip: (gearId: string, change: (s: ShipState) => ShipState) => void
  /** The ship is lost (sunk), with everything in its hold. */
  loseShip: (gearId: string) => void
  /** Moves things between the hero and the ship's hold (`toShip`: from the hero). Returns a log line. */
  moveCargo: (gearId: string, what: CargoMove, toShip: boolean) => string
  /** Opens the shop with this place's stock (from the world map). */
  openShop: (stock: ShopStock) => void
  /** Adds XP (a completed adventure: +1). */
  addXp: (xp: number) => void
  /** Notes a treasure code (e.g. "C1") in the sheet's Treasure box (no treasure tables yet). */
  noteTreasure: (code: string, source: string) => void
  /** Adds a potion (found treasure). */
  addPotion: (key: string) => void
}

/** An owned ship as the world map sees it. */
export type ShipView = {
  gearId: string
  name: string
  hullHp: number
  hardness: number
  crew: number
  cargoTons: number
  state: ShipState
}

/** One thing to move between the hero and a ship's hold. */
export type CargoMove =
  | { kind: 'food'; key: string; count: number }
  | { kind: 'gear'; id: string }
  | { kind: 'potion'; id: string }
  | { kind: 'money'; cp: number }

export type HeroActionsContextValue = {
  /** The sheet registers its handlers (null to unregister). */
  register: (actions: HeroActions | null) => void
  /** The registered handlers, or null if no sheet is registered. */
  current: () => HeroActions | null
}

export const HeroActionsContext = createContext<HeroActionsContextValue | null>(null)

/** Must be used inside <HeroActionsProvider>. */
export function useHeroActions(): HeroActionsContextValue {
  const value = useContext(HeroActionsContext)
  if (!value) throw new Error('useHeroActions must be used inside <HeroActionsProvider>')
  return value
}
