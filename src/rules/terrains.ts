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

export const CLIMATES = ['any', 'temperate', 'cold', 'tropical'] as const
export type Climate = (typeof CLIMATES)[number]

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
  }
}

/** Every terrain type (after startup loading). */
export const allTerrains = (): readonly TerrainType[] => getItemCatalog().terrains
export const findTerrain = (key: string): TerrainType | undefined => getItemCatalog().terrainIndex.get(key)
