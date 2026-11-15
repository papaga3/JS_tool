import { getItemCatalog } from '../data/catalogRegistry'

/**
 * Terrain types (terrain/*.json): the kinds of land a fight, a hex or a dungeon level can be in (user,
 * 2026-11-14: one list, reused later by the world map and dungeon crawl). The wilderness list and its codes
 * follow Wizardawn's BFRPG data file (OGL 1.0a; docs/reference/wizardawn/), which also says where each BFRPG
 * monster lives (monster `terrains`). Each terrain carries a **battle map recipe** for the map generator.
 * Not to be confused with a battle map square's terrain (floor, wall…: battleMap.ts).
 */

export const MAP_LAYOUTS = ['dungeon', 'street', 'outdoor'] as const
export type MapLayout = (typeof MAP_LAYOUTS)[number]

export const MAP_FEATURES = ['wall', 'heavy_cover', 'partial_cover', 'difficult'] as const
export type MapFeature = (typeof MAP_FEATURES)[number]

export const CLIMATES = ['any', 'temperate', 'cold', 'tropical', 'dry'] as const
export type Climate = (typeof CLIMATES)[number]

/** The world map's climate zones (DESIGN_NOTES "Climate zones"). */
export const ZONES = ['tropical', 'temperate', 'cold', 'dry'] as const
export type Zone = (typeof ZONES)[number]

/** Terrain families: spreading across a zone border turns a terrain into that zone's family member. */
export const FAMILIES = ['plains', 'forest', 'hills', 'mountains', 'swamp', 'desert', 'water'] as const
export type Family = (typeof FAMILIES)[number]

/** Wilderness event table groups (terrain events). */
export const EVENT_GROUPS = ['arid', 'forest', 'plains', 'hills', 'water', 'swamp'] as const
export type EventGroup = (typeof EVENT_GROUPS)[number]

/** Names of the difficulty scale usable for foraging (Simple → Extreme; DESIGN_NOTES "Forage difficulty"). */
export const FORAGE_DIFFICULTIES = ['Simple', 'Average', 'Hard', 'Extreme'] as const
export type ForageDifficulty = (typeof FORAGE_DIFFICULTIES)[number]

/** A rectangle on an image in public/assets/ (a world-map sprite). */
export type Sprite = { sheet: string; x: number; y: number; w: number; h: number }

/** How a terrain behaves on the world map (wilderness and water terrains only). */
export type WorldTerrain = {
  family: Family
  /** Chance weight in each zone's climate table (a zone missing here never rolls it). */
  weights: Partial<Record<Zone, number>>
  /** Travel speed modifier, percent (negative slows). */
  speed: number
  /** Forage (or, on water, fishing) difficulty. */
  forage: ForageDifficulty
  eventGroup: EventGroup
  /** Hex fill colour (#rrggbb). */
  color: string
  sprite: Sprite | null
  /** Monsters of this terrain key live here too (new terrains without Wizardawn spawn data). */
  monstersAs: string | null
}

export const SETTINGS = ['urban', 'underground', 'wilderness', 'water'] as const
export type Setting = (typeof SETTINGS)[number]

/** How the battle map generator lays out this terrain. */
export type BattleMapRecipe = {
  /** dungeon: walled room; street: buildings along two sides; outdoor: open ground. */
  layout: MapLayout
  /** Blobs of each feature per 100 squares (walls: boulders, cliffs; heavy cover: trees, pillars…). */
  features: Partial<Record<MapFeature, number>>
  /** Chance of one pond / pool / canal. */
  pondChance: number
  /** Small water patches per 100 squares (swamps). */
  waterPatches: number
  /** Always more than 70% water (lakes, sea). */
  waterHeavy: boolean
}

export type TerrainType = {
  key: string
  name: string
  /** Wizardawn's terrain code (PF, DG…), or null for our own (city). */
  code: string | null
  climate: Climate
  setting: Setting
  description: string
  battleMap: BattleMapRecipe
  /** Null for terrains that never appear on the world map (city, dungeon). */
  world: WorldTerrain | null
}

/** A terrain entry as authored in terrain/*.json (see terrain/README.md). */
export type TerrainEntry = {
  key: string
  name: string
  code?: string | null
  climate: string
  setting: string
  description: string
  battle_map: {
    layout: string
    features?: Record<string, number>
    pond_chance?: number
    water_patches?: number
    water_heavy?: boolean
  }
  world?: {
    family: string
    weights?: Record<string, number>
    speed?: number
    forage: string
    event_group: string
    color: string
    sprite?: { sheet: string; x: number; y: number; w: number; h: number } | null
    monsters_as?: string | null
  }
}

function resolveWorld(e: TerrainEntry, fail: (msg: string) => never): WorldTerrain | null {
  const w = e.world
  if (w === undefined) return null
  if (!w || typeof w !== 'object') fail('"world" must be an object')
  if (!isOneOf(FAMILIES, w.family)) fail(`"world.family" must be one of ${FAMILIES.join(', ')}`)
  if (!isOneOf(FORAGE_DIFFICULTIES, w.forage)) fail(`"world.forage" must be one of ${FORAGE_DIFFICULTIES.join(', ')}`)
  if (!isOneOf(EVENT_GROUPS, w.event_group)) fail(`"world.event_group" must be one of ${EVENT_GROUPS.join(', ')}`)
  if (typeof w.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(w.color)) fail('"world.color" must be "#rrggbb"')
  const weights: Partial<Record<Zone, number>> = {}
  for (const [k, v] of Object.entries(w.weights ?? {})) {
    if (!isOneOf(ZONES, k)) fail(`unknown zone "${k}" in "world.weights" (${ZONES.join(', ')})`)
    if (!isNumber(v) || v < 0) fail(`"world.weights.${k}" must be a number ≥ 0`)
    weights[k as Zone] = v
  }
  const speed = w.speed ?? 0
  if (!isNumber(speed)) fail('"world.speed" must be a number')
  let sprite: Sprite | null = null
  if (w.sprite) {
    const { sheet, x, y, w: sw, h } = w.sprite
    if (typeof sheet !== 'string' || ![x, y, sw, h].every((n) => isNumber(n) && n >= 0))
      fail('"world.sprite" needs sheet, x, y, w, h')
    sprite = { sheet, x, y, w: sw, h }
  }
  const monstersAs = w.monsters_as ?? null
  if (monstersAs !== null && typeof monstersAs !== 'string') fail('"world.monsters_as" must be a terrain key')
  return {
    family: w.family as Family,
    weights,
    speed,
    forage: w.forage as ForageDifficulty,
    eventGroup: w.event_group as EventGroup,
    color: w.color,
    sprite,
    monstersAs,
  }
}

const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T => (list as readonly unknown[]).includes(v)
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Checks and normalizes a terrain entry. Throws with the key on bad data. */
export function resolveTerrain(e: TerrainEntry): TerrainType {
  const fail = (msg: string): never => {
    throw new Error(`terrain "${e.key}": ${msg}`)
  }
  if (typeof e.name !== 'string' || !e.name.trim()) fail('needs a "name"')
  if (typeof e.description !== 'string' || !e.description.trim()) fail('needs a "description"')
  if (e.code !== undefined && e.code !== null && (typeof e.code !== 'string' || !/^[A-Z]{2}$/.test(e.code)))
    fail('"code" must be two capital letters (e.g. "PF") or null')
  if (!isOneOf(CLIMATES, e.climate)) fail(`"climate" must be one of ${CLIMATES.join(', ')}`)
  if (!isOneOf(SETTINGS, e.setting)) fail(`"setting" must be one of ${SETTINGS.join(', ')}`)
  const b = e.battle_map
  if (!b || typeof b !== 'object') fail('needs a "battle_map"')
  if (!isOneOf(MAP_LAYOUTS, b.layout)) fail(`"battle_map.layout" must be one of ${MAP_LAYOUTS.join(', ')}`)
  const features: Partial<Record<MapFeature, number>> = {}
  for (const [k, v] of Object.entries(b.features ?? {})) {
    if (!isOneOf(MAP_FEATURES, k)) fail(`unknown battle map feature "${k}" (${MAP_FEATURES.join(', ')})`)
    if (!isNumber(v) || v < 0) fail(`battle map feature "${k}" must be a number ≥ 0`)
    features[k as MapFeature] = v
  }
  const pondChance = b.pond_chance ?? 0
  if (!isNumber(pondChance) || pondChance < 0 || pondChance > 1) fail('"pond_chance" must be 0–1')
  const waterPatches = b.water_patches ?? 0
  if (!isNumber(waterPatches) || waterPatches < 0) fail('"water_patches" must be a number ≥ 0')
  if (b.water_heavy !== undefined && typeof b.water_heavy !== 'boolean') fail('"water_heavy" must be true or false')
  return {
    key: e.key,
    name: e.name.trim(),
    code: e.code ?? null,
    climate: e.climate as Climate,
    setting: e.setting as Setting,
    description: e.description.trim(),
    battleMap: { layout: b.layout as MapLayout, features, pondChance, waterPatches, waterHeavy: b.water_heavy ?? false },
    world: resolveWorld(e, fail),
  }
}

/** Every terrain type (after startup loading). */
export const allTerrains = (): readonly TerrainType[] => getItemCatalog().terrains
export const findTerrain = (key: string): TerrainType | undefined => getItemCatalog().terrainIndex.get(key)

/** Terrains that can appear on the world map. */
export const worldTerrains = (): readonly TerrainType[] => allTerrains().filter((t) => t.world !== null)

/** The terrain key whose monsters live in this terrain (itself, or `monsters_as`). */
export const monsterTerrainKey = (t: TerrainType): string => t.world?.monstersAs ?? t.key
