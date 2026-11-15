import { isTerrain } from '../rules/battleMap'
import { isMapSize } from '../rules/battleMapGen'
import type { CombatState } from '../rules/combat'
import type { SaveStore } from './store'

/**
 * Saving a running fight (user, 2026-11-14: "save, but clear out when the fight is concluded"). One slot: the
 * fight's state (hero snapshot, enemies, battle map, log) and the key of the scene it belongs to, so a stale
 * fight from another scene is dropped instead of resumed. Cleared when the fight ends and by `newGame()`.
 */
export const FIGHT_SLOT = 'fight'
export const FIGHT_SAVE_VERSION = 1

export type SavedFight = {
  /** Which fight this is (the scene that started it). */
  key: string
  combat: CombatState
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v)
const isPos = (v: unknown): boolean => isObject(v) && isInt(v.x) && isInt(v.y)

function validField(f: unknown): boolean {
  if (f === null) return true
  if (!isObject(f) || !isObject(f.map) || !isPos(f.hero) || typeof f.terrain !== 'string' || !isMapSize(f.size)) return false
  const { width, height, cells } = f.map
  return (
    isInt(width) &&
    isInt(height) &&
    Array.isArray(cells) &&
    cells.length === width * height &&
    cells.every((c) => isObject(c) && isTerrain(c.terrain) && typeof c.water === 'boolean')
  )
}

function validCombat(c: unknown): c is CombatState {
  if (!isObject(c) || !isObject(c.hero) || !isObject(c.turn) || !Array.isArray(c.enemies) || !Array.isArray(c.log))
    return false
  if (!isInt(c.round) || !isInt(c.hero.hp) || !Array.isArray(c.hero.attacks) || !isInt(c.turn.moveUsed)) return false
  if (!validField(c.field ?? null)) return false
  return c.enemies.every(
    (e) =>
      isObject(e) &&
      typeof e.id === 'string' &&
      isInt(e.hp) &&
      (e.pos === null || isPos(e.pos)) &&
      (e.status === 'active' || e.status === 'dead' || e.status === 'fled') &&
      isObject(e.movement) &&
      (e.size === 'normal' || e.size === 'large'),
  )
}

/** Reads a saved fight, tolerating damaged saves: null if there is nothing usable. */
export function readFight(stored: unknown): SavedFight | null {
  if (!isObject(stored) || stored.version !== FIGHT_SAVE_VERSION || !isObject(stored.data)) return null
  const { key, combat } = stored.data
  if (typeof key !== 'string' || !validCombat(combat)) return null
  return { key, combat: { ...combat, field: combat.field ?? null } }
}

export const loadFight = async (store: SaveStore): Promise<SavedFight | null> => readFight(await store.load(FIGHT_SLOT))

export const saveFight = (store: SaveStore, fight: SavedFight): Promise<void> =>
  store.save(FIGHT_SLOT, { version: FIGHT_SAVE_VERSION, data: fight })

export const clearFight = (store: SaveStore): Promise<void> => store.remove(FIGHT_SLOT)
