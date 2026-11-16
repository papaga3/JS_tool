import { EMPTY_ADVENTURE_STATE, isAdventureType, type Adventure, type AdventureState } from '../rules/adventure'
import { clampHeat, type City } from '../rules/city'
import { readPlot } from './plotSave'
import { readScenes } from './sceneSave'
import type { SaveStore } from './store'

/**
 * Saving adventure state: the running adventure, every known city (name, heat, base heat), the current
 * city and "must leave", and the last log line.
 */
export const ADVENTURE_SLOT = 'adventure'
/**
 * 2: one `city: {name, heat, mustLeave}` became `cities[]` + `currentCityId` + `mustLeave` (heat decays
 * in the cities the hero is away from). Version 1 saves are converted (base heat 0).
 */
export const ADVENTURE_SAVE_VERSION = 2

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

function readAdventure(v: unknown): Adventure | null {
  if (!isObject(v)) return null
  const { id, type, threat, threatChoice, heroLevel, startedAt, cityId, dungeonId } = v
  const plot = type === 'urban' ? readPlot(v.plot) : null
  const scenes = type === 'urban' ? readScenes(v.scenes) : null
  if (typeof id !== 'string' || !isAdventureType(type)) return null
  if (typeof threat !== 'number' || !Number.isInteger(threat) || threat < 1) return null
  if (threatChoice !== 'level' && threatChoice !== 'random') return null
  if (typeof heroLevel !== 'number' || typeof startedAt !== 'string') return null
  return {
    id,
    type,
    threat,
    threatChoice,
    heroLevel,
    startedAt,
    ...(typeof cityId === 'string' ? { cityId } : {}),
    ...(type === 'dungeon' && typeof dungeonId === 'string' ? { dungeonId } : {}),
    ...(plot ? { plot } : {}),
    ...(scenes ? { scenes } : {}),
  }
}

function readCity(v: unknown): City | null {
  if (!isObject(v)) return null
  const { id, name, heat, baseHeat } = v
  if (typeof id !== 'string' || typeof name !== 'string' || !name.trim() || typeof heat !== 'number') return null
  return { id, name, heat: clampHeat(heat), baseHeat: typeof baseHeat === 'number' ? clampHeat(baseHeat) : 0 }
}

/** Version 1 stored one city without an id. */
function readV1(data: Record<string, unknown>): AdventureState {
  const current = readAdventure(data.current)
  const old = data.city
  if (!isObject(old) || typeof old.name !== 'string' || !old.name.trim() || typeof old.heat !== 'number')
    return { ...EMPTY_ADVENTURE_STATE, current }
  const city: City = { id: 'city-1', name: old.name, heat: clampHeat(old.heat), baseHeat: 0 }
  return {
    ...EMPTY_ADVENTURE_STATE,
    current: current?.type === 'urban' ? { ...current, cityId: city.id } : current,
    cities: [city],
    currentCityId: city.id,
    mustLeave: old.mustLeave === true,
    lastLog: typeof data.lastLog === 'string' ? data.lastLog : null,
  }
}

/** Turns stored data into adventure state, tolerating damaged saves. Null if there is nothing usable. */
export function readAdventureState(stored: unknown): AdventureState | null {
  if (!isObject(stored) || typeof stored.version !== 'number' || !isObject(stored.data)) return null
  if (stored.version > ADVENTURE_SAVE_VERSION) return null
  const { data } = stored
  if (stored.version < 2) return readV1(data)
  const cities = (Array.isArray(data.cities) ? data.cities : [])
    .map(readCity)
    .filter((c): c is City => c !== null)
  const currentCityId =
    typeof data.currentCityId === 'string' && cities.some((c) => c.id === data.currentCityId)
      ? data.currentCityId
      : null
  return {
    current: readAdventure(data.current),
    cities,
    currentCityId,
    mustLeave: currentCityId !== null && data.mustLeave === true,
    lastLog: typeof data.lastLog === 'string' ? data.lastLog : null,
    defyDeathCount:
      typeof data.defyDeathCount === 'number' && Number.isInteger(data.defyDeathCount) && data.defyDeathCount >= 0
        ? data.defyDeathCount
        : 0,
  }
}

export async function loadAdventureState(store: SaveStore): Promise<AdventureState | null> {
  return readAdventureState(await store.load(ADVENTURE_SLOT))
}

export async function saveAdventureState(store: SaveStore, state: AdventureState): Promise<void> {
  await store.save(ADVENTURE_SLOT, { version: ADVENTURE_SAVE_VERSION, savedAt: new Date().toISOString(), data: state })
}
