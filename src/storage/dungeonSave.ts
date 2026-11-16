import type { DungeonState } from '../rules/dungeon'
import type { Expedition } from '../rules/dungeonTurns'
import type { SaveStore } from './store'

/**
 * Saving dungeons (DESIGN_NOTES "Dungeon adventures"): every dungeon the hero has found (by world hex key: type,
 * size, wings, denizens, threat, rooms and what was in them, XP paid) and the running expedition, if any.
 */
export const DUNGEON_SLOT = 'dungeons'
export const DUNGEON_SAVE_VERSION = 1

export type DungeonsState = {
  dungeons: Record<string, DungeonState>
  expedition: Expedition | null
}

export const EMPTY_DUNGEONS: DungeonsState = { dungeons: {}, expedition: null }

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v)

/** A stored dungeon, checked on its main fields (rooms and their contents are trusted as saved). */
function readDungeon(v: unknown): DungeonState | null {
  if (!isObject(v)) return null
  const { id, name, terrain, category, typeKey, wings, denizens, threat, noise, rooms } = v
  if (typeof id !== 'string' || typeof name !== 'string' || typeof terrain !== 'string') return null
  if (typeof category !== 'string' || typeof typeKey !== 'string' || !isInt(noise)) return null
  if (!Array.isArray(wings) || !wings.every((w) => isObject(w) && isInt(w.quota) && isInt(w.made))) return null
  if (!Array.isArray(denizens) || !Array.isArray(rooms) || !isObject(threat) || !isInt(threat.value)) return null
  if (!rooms.every((r) => isObject(r) && typeof r.id === 'string' && isInt(r.level) && isInt(r.x) && isInt(r.y))) return null
  // roleMonsters (2026-11-16) is optional: dungeons saved before it keep the denizen list's monsters.
  if (v.roleMonsters !== undefined && !isObject(v.roleMonsters)) return { ...(v as unknown as DungeonState), roleMonsters: undefined }
  return v as unknown as DungeonState
}

function readExpedition(v: unknown, dungeons: Record<string, DungeonState>): Expedition | null {
  if (!isObject(v) || typeof v.dungeonId !== 'string' || !dungeons[v.dungeonId] || !isInt(v.turns)) return null
  return {
    dungeonId: v.dungeonId,
    roomId: typeof v.roomId === 'string' ? v.roomId : null,
    prevRoomId: typeof v.prevRoomId === 'string' ? v.prevRoomId : null,
    turns: v.turns,
    sinceCheck: isInt(v.sinceCheck) ? v.sinceCheck : 0,
    firstAid: v.firstAid === true,
    mapClue: v.mapClue === true,
    wandering: isObject(v.wandering) ? (v.wandering as unknown as Expedition['wandering']) : null,
    log: Array.isArray(v.log) ? v.log.filter((l): l is string => typeof l === 'string') : [],
  }
}

/** Turns stored data into dungeon state, dropping damaged dungeons. Null if there is nothing usable. */
export function readDungeonsState(stored: unknown): DungeonsState | null {
  if (!isObject(stored) || !isInt(stored.version) || !isObject(stored.data)) return null
  if (stored.version > DUNGEON_SAVE_VERSION) return null
  const raw = isObject(stored.data.dungeons) ? stored.data.dungeons : {}
  const dungeons: Record<string, DungeonState> = {}
  for (const [key, v] of Object.entries(raw)) {
    const d = readDungeon(v)
    if (d && d.id === key) dungeons[key] = d
  }
  return { dungeons, expedition: readExpedition(stored.data.expedition, dungeons) }
}

export async function loadDungeonsState(store: SaveStore): Promise<DungeonsState | null> {
  return readDungeonsState(await store.load(DUNGEON_SLOT))
}

export async function saveDungeonsState(store: SaveStore, state: DungeonsState): Promise<void> {
  await store.save(DUNGEON_SLOT, { version: DUNGEON_SAVE_VERSION, savedAt: new Date().toISOString(), data: state })
}
