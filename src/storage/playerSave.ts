import { findEffect, type ActiveStatusEffect, type EffectSource, type Player } from '../game/player'
import { TIME_UNITS, type EffectDuration, type TimeUnit } from '../rules/effects'
import type { SaveStore } from './store'

/**
 * Saving the in-game player (its status effects). Rule-driven effects (encumbrance) are not saved:
 * their rule re-derives them. Instances whose effect no longer exists in effect.json are dropped.
 */
export const PLAYER_SLOT = 'player'
/** 2: `turns` became `duration: {amount, unit}` (spells use rounds, hours…); adds `casterLevel`. */
export const PLAYER_SAVE_VERSION = 2

/** Sources stored in saves; rule-driven ones are re-derived instead. */
const SAVED_SOURCES: readonly EffectSource[] = ['manual', 'potion', 'spell', 'wilderness']

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

function readEffect(v: unknown): ActiveStatusEffect | null {
  if (!isObject(v)) return null
  const { id, key, source, origin, turns, casterLevel, untilDay } = v
  if (typeof id !== 'string' || typeof key !== 'string') return null
  if (!SAVED_SOURCES.includes(source as EffectSource)) return null
  const def = findEffect(key)
  if (!def) return null
  return {
    id,
    key,
    // The current name from effect.json, in case it was renamed.
    name: def.name,
    source: source as EffectSource,
    ...(typeof origin === 'string' ? { origin } : {}),
    ...readDuration(v.duration, turns),
    ...(typeof casterLevel === 'number' ? { casterLevel } : {}),
    ...(typeof untilDay === 'number' ? { untilDay } : {}),
  }
}

/** A saved duration; version-1 saves stored `turns` (a number of turns) instead. */
function readDuration(duration: unknown, turns: unknown): { duration?: EffectDuration } {
  if (isObject(duration) && typeof duration.amount === 'number' && TIME_UNITS.includes(duration.unit as TimeUnit)) {
    return { duration: { amount: duration.amount, unit: duration.unit as TimeUnit } }
  }
  if (typeof turns === 'number') return { duration: { amount: turns, unit: 'turn' } }
  return {}
}

/** Turns stored data into a player, tolerating old or damaged saves. Null if there is nothing usable. */
export function readPlayer(stored: unknown): Player | null {
  if (!isObject(stored) || typeof stored.version !== 'number' || !isObject(stored.data)) return null
  if (stored.version > PLAYER_SAVE_VERSION) return null
  const list = Array.isArray(stored.data.statusEffects) ? stored.data.statusEffects : []
  return {
    statusEffects: list.map(readEffect).filter((e): e is ActiveStatusEffect => e !== null),
  }
}

export async function loadPlayer(store: SaveStore): Promise<Player | null> {
  return readPlayer(await store.load(PLAYER_SLOT))
}

export async function savePlayer(store: SaveStore, player: Player): Promise<void> {
  const data: Player = {
    statusEffects: player.statusEffects.filter((e) => SAVED_SOURCES.includes(e.source)),
  }
  await store.save(PLAYER_SLOT, { version: PLAYER_SAVE_VERSION, savedAt: new Date().toISOString(), data })
}
