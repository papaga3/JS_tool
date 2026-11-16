import { FEATURE_TYPES, SETTLEMENT_SIZES, type Feature, type WorldHex, type WorldState } from '../rules/world'
import type { SaveStore } from './store'

/** Saving the world map: seed, size, climate cuts, generated hexes (terrain + feature) and the hero's hex. */
export const WORLD_SLOT = 'world'
export const WORLD_SAVE_VERSION = 1

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isInt = (v: unknown): v is number => isNum(v) && Number.isInteger(v)

function readFeature(v: unknown): Feature | undefined {
  if (!isObject(v)) return undefined
  const { type, sub, name, details, used, size, cityId, inn, complete } = v
  if (!(FEATURE_TYPES as readonly unknown[]).includes(type) || typeof sub !== 'string' || typeof name !== 'string')
    return undefined
  return {
    type: type as Feature['type'],
    sub,
    name,
    details: Array.isArray(details) ? details.filter((d): d is string => typeof d === 'string') : [],
    ...(used === true ? { used: true } : {}),
    ...((SETTLEMENT_SIZES as readonly unknown[]).includes(size) ? { size: size as Feature['size'] } : {}),
    ...(typeof cityId === 'string' ? { cityId } : {}),
    ...(inn === 'cheap' || inn === 'fancy' ? { inn } : {}),
    ...(complete === true ? { complete: true } : {}),
  }
}

/** Turns stored data into world state, tolerating damaged hexes. Null if there is nothing usable. */
export function readWorldState(stored: unknown): WorldState | null {
  if (!isObject(stored) || !isInt(stored.version) || !isObject(stored.data)) return null
  if (stored.version > WORLD_SAVE_VERSION) return null
  const { seed, size, cuts, hexes, hero } = stored.data
  if (!isInt(seed) || !isObject(size) || !isInt(size.width) || !isInt(size.height)) return null
  if (!isObject(cuts) || !isNum(cuts.cold) || !isNum(cuts.dry) || !isNum(cuts.tropical)) return null
  if (!isObject(hero) || !isInt(hero.i) || !isInt(hero.j) || !isObject(hexes)) return null
  const out: Record<string, WorldHex> = {}
  for (const [key, v] of Object.entries(hexes)) {
    if (!/^-?\d+,-?\d+$/.test(key) || !isObject(v) || typeof v.t !== 'string') continue
    const f = readFeature(v.f)
    out[key] = f ? { t: v.t, f } : { t: v.t }
  }
  const d = stored.data
  const threshold = (v: unknown) => (isInt(v) && v >= 1 ? v : 1)
  const prev = d.prevHex
  return {
    seed,
    size: { width: size.width, height: size.height },
    cuts: { cold: cuts.cold, dry: cuts.dry, tropical: cuts.tropical },
    hexes: out,
    hero: { i: hero.i, j: hero.j },
    day: isNum(d.day) && d.day >= 0 ? d.day : 0,
    foodAttemptDay: isInt(d.foodAttemptDay) ? d.foodAttemptDay : null,
    eventThreshold: threshold(d.eventThreshold),
    featureThreshold: threshold(d.featureThreshold),
    prevHex: isObject(prev) && isInt(prev.i) && isInt(prev.j) ? { i: prev.i, j: prev.j } : null,
    sellableSpells: Array.isArray(d.sellableSpells) ? d.sellableSpells.filter((k): k is string => typeof k === 'string') : [],
    spellMasterSeason: isInt(d.spellMasterSeason) ? d.spellMasterSeason : null,
    passageHullDamage: isInt(d.passageHullDamage) && d.passageHullDamage > 0 ? d.passageHullDamage : 0,
  }
}

export async function loadWorldState(store: SaveStore): Promise<WorldState | null> {
  return readWorldState(await store.load(WORLD_SLOT))
}

export async function saveWorldState(store: SaveStore, state: WorldState | null): Promise<void> {
  if (!state) {
    await store.remove(WORLD_SLOT)
    return
  }
  await store.save(WORLD_SLOT, { version: WORLD_SAVE_VERSION, savedAt: new Date().toISOString(), data: state })
}
