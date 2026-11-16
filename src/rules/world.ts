import { computeClimateCuts, zoneAt, type ClimateCuts } from './climate'
import { defaultRng, rollDie, shuffled, weightedPick, type Rng } from './dice'
import {
  hexDistance,
  hexesWithin,
  hexKey,
  hexNeighbors,
  hexRing,
  inMap,
  ORIGIN,
  parseHexKey,
  type Hex,
  type MapSize,
} from './hex'
import { findTerrain, worldTerrains, type TerrainType, type Zone } from './terrains'
import { pickSellableSpells } from './scrolls'

/**
 * The world map (DESIGN_NOTES "Wilderness adventures and the world map"): a seeded rectangle of hexes,
 * divided into climate zones, whose terrain is generated within 15 hexes of the hero as they travel.
 * Pure: every function returns a new state; dice come from an injectable RNG.
 */

/** Terrain is kept generated within this many hexes of the hero (user). */
export const REVEAL_RADIUS = 15
/** Default map size, rows × columns (user; the DM can change it). */
export const DEFAULT_MAP_SIZE: MapSize = { width: 350, height: 350 }
/** "Largest contiguous region near this hex": generated hexes within this distance (Claude, confirmed). */
export const NEARBY_REGION_RADIUS = 3
/** Chance a 7–8 (or an unclaimed hex) copies the largest nearby region (user). */
export const NEARBY_REGION_CHANCE = 0.2
export const DEFAULT_START_TOWN = 'Kau'

export const FEATURE_TYPES = ['ruin', 'natural', 'structure', 'settlement', 'dungeon'] as const
export type FeatureType = (typeof FEATURE_TYPES)[number]

export const SETTLEMENT_SIZES = ['hamlet', 'village', 'town', 'metropolis'] as const
export type SettlementSize = (typeof SETTLEMENT_SIZES)[number]

/** Something found on a hex (at most one per hex). Fields beyond `type` depend on the type. */
export type Feature = {
  type: FeatureType
  /** Sub-type key (e.g. "temple", "hot_spring", "road_inn"); settlements use their size. */
  sub: string
  name: string
  /** Rolled exterior flavor lines. */
  details: string[]
  /** Investigated / explored already (once per feature). */
  used?: boolean
  /** Settlements. */
  size?: SettlementSize
  /** Settlements that host urban adventures: the city in AdventureState. */
  cityId?: string
  /** Road inns. */
  inn?: 'cheap' | 'fancy'
  /** Dungeons: fully explored (marked on the map). */
  complete?: boolean
}

export type WorldHex = {
  /** Terrain key. */
  t: string
  f?: Feature
}

export type WorldState = {
  seed: number
  size: MapSize
  cuts: ClimateCuts
  /** Generated hexes by hexKey. */
  hexes: Record<string, WorldHex>
  hero: Hex
  /** The global clock in days since the game began (fractional during travel; seasons follow it). */
  day: number
  /** The whole day (floor of `day`) of the last forage / hunt / fish attempt (one a day), or null. */
  foodAttemptDay: number | null
  /** Wilderness thresholds (1d8 ≤ threshold → event / feature); reset to 1 each wilderness adventure. */
  eventThreshold: number
  featureThreshold: number
  /** The hex the hero came from (a "back" move returns there). */
  prevHex: Hex | null
  /** Spell keys whose scrolls shops sell (20 % per level, picked at a new game). */
  sellableSpells: string[]
  /** Season index (travel.ts `seasonIndex`) of the hero's last spell-master search (once a season), or null. */
  spellMasterSeason: number | null
  /** Hull damage of the current ship passage's caravel (a fresh one each passage: reset on reaching land). */
  passageHullDamage: number
}

/** Fields every new world starts with. */
export const FRESH_WORLD_CLOCK = {
  day: 0,
  foodAttemptDay: null,
  eventThreshold: 1,
  featureThreshold: 1,
  prevHex: null,
  spellMasterSeason: null,
  passageHullDamage: 0,
} as const

export const zoneOf = (world: Pick<WorldState, 'size' | 'seed' | 'cuts'>, h: Hex): Zone =>
  zoneAt(h, world.size, world.seed, world.cuts)

export const worldHex = (world: WorldState, h: Hex): WorldHex | undefined => world.hexes[hexKey(h)]

export const isKnown = (world: WorldState, h: Hex): boolean => worldHex(world, h) !== undefined

/** The terrain of a family that belongs to a zone (highest weight), or null if the zone has none. */
export function familyMember(family: string, zone: Zone): TerrainType | null {
  let best: TerrainType | null = null
  for (const t of worldTerrains()) {
    const w = t.world!
    if (w.family !== family || !(w.weights[zone] ?? 0)) continue
    if (!best || (w.weights[zone] ?? 0) > (best.world!.weights[zone] ?? 0)) best = t
  }
  return best
}

/**
 * The terrain `key` becomes when it spreads into a hex of `zone` (option B, user): water stays water; a
 * terrain that belongs to the zone stays; otherwise the zone's member of its family; null if none.
 */
export function convertToZone(key: string, zone: Zone): string | null {
  const t = findTerrain(key)
  if (!t?.world) return null
  if (t.world.family === 'water' || (t.world.weights[zone] ?? 0) > 0) return key
  return familyMember(t.world.family, zone)?.key ?? null
}

/** Rolls a terrain on a zone's climate table. */
export function rollClimateTerrain(zone: Zone, rng: Rng = defaultRng): string {
  const pick = weightedPick(
    worldTerrains().map((t) => ({ item: t.key, weight: t.world!.weights[zone] ?? 0 })),
    rng,
  )
  if (!pick) throw new Error(`no terrain can appear in the ${zone} zone`)
  return pick
}

/**
 * The terrain of the largest contiguous region of generated hexes within NEARBY_REGION_RADIUS of `h`
 * (ties broken at random), or null if none is generated.
 */
export function largestNearbyRegion(hexes: Record<string, WorldHex>, h: Hex, rng: Rng = defaultRng): string | null {
  const area = new Map<string, string>()
  for (const n of hexesWithin(h, NEARBY_REGION_RADIUS)) {
    const wh = hexes[hexKey(n)]
    if (wh) area.set(hexKey(n), wh.t)
  }
  const seen = new Set<string>()
  let best: { terrain: string; size: number }[] = []
  for (const [key, terrain] of area) {
    if (seen.has(key)) continue
    let size = 0
    const stack = [key]
    seen.add(key)
    while (stack.length) {
      const cur = parseHexKey(stack.pop()!)!
      size++
      for (const nb of hexNeighbors(cur)) {
        const nk = hexKey(nb)
        if (!seen.has(nk) && area.get(nk) === terrain) {
          seen.add(nk)
          stack.push(nk)
        }
      }
    }
    if (!best.length || size > best[0].size) best = [{ terrain, size }]
    else if (size === best[0].size) best.push({ terrain, size })
  }
  if (!best.length) return null
  return best[Math.floor(rng() * best.length)].terrain
}

/** A fresh terrain for a hex: 20 % the largest nearby region (converted), else the zone's climate table. */
function freshTerrain(hexes: Record<string, WorldHex>, h: Hex, zone: Zone, rng: Rng): string {
  if (rng() < NEARBY_REGION_CHANCE) {
    const near = largestNearbyRegion(hexes, h, rng)
    const converted = near ? convertToZone(near, zone) : null
    if (converted) return converted
  }
  return rollClimateTerrain(zone, rng)
}

/**
 * Generates every not-yet-generated hex within `radius` of `center` (inside the map), ring by ring outward
 * (user rule): each generated hex next to the new ring is a source (random order) and rolls 1d8; on 1–6 up
 * to that many of its ungenerated neighbours in the ring take its terrain (converted to their zone); hexes
 * no source claimed get a fresh terrain. Already generated hexes never change. This is also the DM's
 * "reveal" function.
 */
export function generateTerrain(world: WorldState, center: Hex, radius: number, rng: Rng = defaultRng): WorldState {
  const hexes = { ...world.hexes }
  let changed = false
  for (let r = 0; r <= radius; r++) {
    const pending = hexRing(center, r).filter((h) => inMap(h, world.size) && !hexes[hexKey(h)])
    if (!pending.length) continue
    changed = true
    const pendingKeys = new Set(pending.map(hexKey))
    const claimed = new Map<string, string | null>()
    const sourceKeys = new Set<string>()
    for (const h of pending)
      for (const nb of hexNeighbors(h)) if (hexes[hexKey(nb)]) sourceKeys.add(hexKey(nb))
    for (const sk of shuffled([...sourceKeys], rng)) {
      const roll = rollDie(8, rng)
      if (roll > 6) continue
      const src = parseHexKey(sk)!
      const targets = shuffled(
        hexNeighbors(src).filter((nb) => pendingKeys.has(hexKey(nb)) && !claimed.has(hexKey(nb))),
        rng,
      ).slice(0, roll)
      for (const t of targets) claimed.set(hexKey(t), convertToZone(hexes[sk].t, zoneOf(world, t)))
    }
    for (const h of shuffled(pending, rng)) {
      const key = hexKey(h)
      hexes[key] = { t: claimed.get(key) ?? freshTerrain(hexes, h, zoneOf(world, h), rng) }
    }
  }
  return changed ? { ...world, hexes } : world
}

/** Keeps the REVEAL_RADIUS around the hero generated. */
export const revealAroundHero = (world: WorldState, rng: Rng = defaultRng): WorldState =>
  generateTerrain(world, world.hero, REVEAL_RADIUS, rng)

/** A random 32-bit world seed. */
export const rollWorldSeed = (rng: Rng = defaultRng): number => Math.floor(rng() * 0x7fffffff)

/**
 * A new world: climate cuts for the seed, the start town (a metropolis, user) on the origin hex, whose
 * terrain is always its zone's plains (user), then the 15-hex radius around it.
 */
export function createWorld(
  options: { seed: number; size?: MapSize; townName?: string; townCityId?: string },
  rng: Rng = defaultRng,
): WorldState {
  const size = options.size ?? DEFAULT_MAP_SIZE
  const cuts = computeClimateCuts(size, options.seed)
  const base: WorldState = {
    seed: options.seed,
    size,
    cuts,
    hexes: {},
    hero: ORIGIN,
    ...FRESH_WORLD_CLOCK,
    sellableSpells: pickSellableSpells(rng),
  }
  const plains = familyMember('plains', zoneOf(base, ORIGIN))
  if (!plains) throw new Error('no plains terrain for the start town')
  const town: Feature = {
    type: 'settlement',
    sub: 'metropolis',
    size: 'metropolis',
    name: options.townName?.trim() || DEFAULT_START_TOWN,
    details: [],
    ...(options.townCityId ? { cityId: options.townCityId } : {}),
  }
  const world: WorldState = { ...base, hexes: { [hexKey(ORIGIN)]: { t: plains.key, f: town } } }
  return revealAroundHero(world, rng)
}

/** Hexes of the map that are generated, with their coordinates. */
export function knownHexes(world: WorldState): { hex: Hex; data: WorldHex }[] {
  return Object.entries(world.hexes).map(([key, data]) => ({ hex: parseHexKey(key)!, data }))
}

/** Generated hexes within `r` of a hex. */
export const knownWithin = (world: WorldState, h: Hex, r: number): Hex[] =>
  knownHexes(world)
    .map((k) => k.hex)
    .filter((x) => hexDistance(x, h) <= r)

/** The nearest known settlement to the hero (escaping a dungeon by Teleport / Word of Recall), or null. */
export function nearestSettlement(world: WorldState): { hex: Hex; feature: Feature } | null {
  let best: { hex: Hex; feature: Feature; d: number } | null = null
  for (const [key, wh] of Object.entries(world.hexes)) {
    if (wh.f?.type !== 'settlement') continue
    const hex = parseHexKey(key)
    if (!hex) continue
    const d = hexDistance(world.hero, hex)
    if (!best || d < best.d) best = { hex, feature: wh.f, d }
  }
  return best && { hex: best.hex, feature: best.feature }
}
