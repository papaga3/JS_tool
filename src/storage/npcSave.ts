import type { Npc } from '../rules/npc'
import type { SaveStore } from './store'

/** Saving NPCs: every NPC in every location, in slot `npcs`. */
export const NPC_SLOT = 'npcs'
export const NPC_SAVE_VERSION = 1

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

function readNpc(v: unknown): Npc | null {
  if (!isObject(v)) return null
  const { id, name, locationId, notes } = v
  if (typeof id !== 'string' || typeof name !== 'string' || !name.trim() || typeof locationId !== 'string') return null
  return { id, name, locationId, notes: typeof notes === 'string' ? notes : '' }
}

/** Turns stored data into NPCs, dropping damaged entries. Null if there is nothing usable. */
export function readNpcs(stored: unknown): Npc[] | null {
  if (!isObject(stored) || typeof stored.version !== 'number' || stored.version > NPC_SAVE_VERSION) return null
  if (!isObject(stored.data) || !Array.isArray(stored.data.npcs)) return null
  return stored.data.npcs.map(readNpc).filter((n): n is Npc => n !== null)
}

export async function loadNpcs(store: SaveStore): Promise<Npc[] | null> {
  return readNpcs(await store.load(NPC_SLOT))
}

export async function saveNpcs(store: SaveStore, npcs: Npc[]): Promise<void> {
  await store.save(NPC_SLOT, { version: NPC_SAVE_VERSION, savedAt: new Date().toISOString(), data: { npcs } })
}
