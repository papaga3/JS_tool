import { hexDistance, hexKey, hexNeighbors, inMap, sameHex, type Hex } from './hex'
import { findTerrain } from './terrains'
import { isKnown, worldHex, type WorldState } from './world'

/**
 * Time and travel on the world map (DESIGN_NOTES "Travel"):
 * - **1 hex = 1 day** at base pace; every speed is a percentage: hexes per day = 1 + speed % / 100, where
 *   speed % = travel speed (mount + navigation) + the entered hex's terrain modifier (+ effects such as
 *   sick −50). **Minimum 0.25 hexes per day.**
 * - Water hexes need a ship: an owned vessel (small boats: freshwater only) or ship passage (+100 %).
 *   Terrain modifiers don't apply on water.
 * - The player picks a known hex; the path with the fewest days is found (A*).
 * - The global clock (`day`, fractional) drives food (1 a day, none in a town) and the seasons
 *   (wet → dry → cold, 20 days each).
 */

export const MIN_HEXES_PER_DAY = 0.25
export const DAYS_PER_SEASON = 20
export const SEASONS = ['wet', 'dry', 'cold'] as const
export type Season = (typeof SEASONS)[number]

export const SEASON_NAMES: Record<Season, string> = { wet: 'Wet season', dry: 'Dry season', cold: 'Cold season' }

export const seasonOf = (day: number): Season => SEASONS[Math.floor(Math.max(0, day) / DAYS_PER_SEASON) % SEASONS.length]
/** 1-based day within the current season. */
export const dayOfSeason = (day: number): number => (Math.floor(Math.max(0, day)) % DAYS_PER_SEASON) + 1
/** Index of the season since the game began (0, 1, 2…): the spell master's once-a-season cooldown. */
export const seasonIndex = (day: number): number => Math.floor(Math.max(0, day) / DAYS_PER_SEASON)

/** "Day 12 (Wet season, day 12)". */
export const describeDay = (day: number): string =>
  `Day ${Math.floor(day) + 1} (${SEASON_NAMES[seasonOf(day)]}, day ${dayOfSeason(day)})`

/** Hexes per day for a speed percentage (never below the minimum). */
export const hexesPerDay = (speedPercent: number): number => Math.max(MIN_HEXES_PER_DAY, 1 + speedPercent / 100)

/** What the hero can sail on. */
export type Vessel = {
  /** Speed % on water (an owned ship's from its miles/day; ship passage +100). */
  speed: number
  /** Can it go on the sea (small boats are freshwater only)? */
  seaGoing: boolean
  name: string
}

export type TravelOptions = {
  /** Land travel speed %: mount + navigation bonus (`travelSpeed().total`). */
  landSpeed: number
  /** Extra speed % from effects (sick −50), added on land and water. */
  speedModifier?: number
  /** The best vessel the hero can use, or null (water hexes can't be entered). */
  vessel: Vessel | null
}

/** Days it takes to enter a hex, or null if the hero can't enter it (water without a fitting ship). */
export function enterCost(world: WorldState, h: Hex, opt: TravelOptions): number | null {
  const wh = worldHex(world, h)
  if (!wh || !inMap(h, world.size)) return null
  const t = findTerrain(wh.t)
  if (!t?.world) return null
  const mod = opt.speedModifier ?? 0
  if (t.setting === 'water') {
    if (!opt.vessel) return null
    if (t.key === 'sea' && !opt.vessel.seaGoing) return null
    return 1 / hexesPerDay(opt.vessel.speed + mod)
  }
  return 1 / hexesPerDay(opt.landSpeed + t.world.speed + mod)
}

export type Route = {
  /** Hexes entered, in order (not the start). */
  path: Hex[]
  /** Total days. */
  days: number
}

/** The route with the fewest days from `from` to `to` over known hexes (A*), or null if none. */
export function findRoute(world: WorldState, from: Hex, to: Hex, opt: TravelOptions): Route | null {
  if (sameHex(from, to)) return { path: [], days: 0 }
  if (!isKnown(world, to) || enterCost(world, to, opt) === null) return null
  // The cheapest possible step, for an admissible heuristic.
  const fastest = 1 / hexesPerDay(Math.max(opt.landSpeed, opt.vessel?.speed ?? -Infinity) + (opt.speedModifier ?? 0))
  const startKey = hexKey(from)
  const g = new Map<string, number>([[startKey, 0]])
  const came = new Map<string, string>()
  const hexOf = new Map<string, Hex>([[startKey, from]])
  const open: { key: string; f: number }[] = [{ key: startKey, f: hexDistance(from, to) * fastest }]
  const closed = new Set<string>()
  const goal = hexKey(to)
  while (open.length) {
    // A small binary-heap-free pop: fine for the few thousand known hexes.
    let best = 0
    for (let n = 1; n < open.length; n++) if (open[n].f < open[best].f) best = n
    const { key } = open.splice(best, 1)[0]
    if (closed.has(key)) continue
    if (key === goal) break
    closed.add(key)
    const cur = hexOf.get(key)!
    for (const nb of hexNeighbors(cur)) {
      const nk = hexKey(nb)
      if (closed.has(nk)) continue
      const cost = enterCost(world, nb, opt)
      if (cost === null) continue
      const ng = g.get(key)! + cost
      if (ng < (g.get(nk) ?? Infinity)) {
        g.set(nk, ng)
        came.set(nk, key)
        hexOf.set(nk, nb)
        open.push({ key: nk, f: ng + hexDistance(nb, to) * fastest })
      }
    }
  }
  if (!g.has(goal)) return null
  const path: Hex[] = []
  for (let k: string | undefined = goal; k && k !== startKey; k = came.get(k)) path.unshift(hexOf.get(k)!)
  return { path, days: g.get(goal)! }
}

/** Whole days that start between clock `from` and `from + days` (each uses 1 food). */
export const daysCrossed = (from: number, days: number): number =>
  Math.max(0, Math.floor(from + days + 1e-9) - Math.floor(from + 1e-9))

/** True when the hex holds a settlement (no food needed there). */
export const isTownHex = (world: WorldState, h: Hex): boolean => worldHex(world, h)?.f?.type === 'settlement'

/**
 * Food a route needs from clock `from`: 1 for each whole day that starts on the way, except days that
 * start on arriving in a town.
 */
export function routeFood(world: WorldState, from: number, route: Route, opt: TravelOptions): number {
  let clock = from
  let food = 0
  for (const h of route.path) {
    const cost = enterCost(world, h, opt) ?? 0
    const crossed = daysCrossed(clock, cost)
    if (!isTownHex(world, h)) food += crossed
    clock += cost
  }
  return food
}

/**
 * How far along a route the food lasts: the index of the last hex reached before a day starts with no
 * food (the whole route if it lasts).
 */
export function foodLastsUntil(world: WorldState, from: number, route: Route, opt: TravelOptions, food: number): number {
  let clock = from
  let left = food
  for (let n = 0; n < route.path.length; n++) {
    const h = route.path[n]
    const cost = enterCost(world, h, opt) ?? 0
    const need = isTownHex(world, h) ? 0 : daysCrossed(clock, cost)
    if (need > left) return n - 1
    left -= need
    clock += cost
  }
  return route.path.length - 1
}

/** Moves the hero one hex: sets the clock forward by the step's cost and remembers the hex left behind. */
export function stepTo(world: WorldState, h: Hex, days: number): WorldState {
  return { ...world, hero: h, prevHex: world.hero, day: world.day + Math.max(0, days) }
}

/** Passes whole days in place (resting, can't move, waiting). */
export const passDays = (world: WorldState, days: number): WorldState => ({ ...world, day: world.day + Math.max(0, days) })

/** Resting in the wilderness (user): 1 full day, full rest (HP to max, spells readied), 2 food (1 extra). */
export const WILD_REST_DAYS = 1
export const WILD_REST_FOOD = 2

/** Days from now to the start of the next whole day (a full day if the clock is on a day boundary). */
export const restOfDay = (day: number): number => {
  const left = Math.ceil(day + 1e-9) - day
  return left < 1e-9 ? 1 : left
}
