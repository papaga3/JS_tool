/**
 * Non-player characters. A first, minimal model: the NPC system (generation, reactions, relationships,
 * urban adventure roles) will grow from here once the user supplies its rules.
 * Each NPC belongs to one location (`Location.id` from location.ts: a city or a dungeon).
 */
export type Npc = {
  id: string
  name: string
  /** `city:<id>` or `dungeon:<adventure id>`; see location.ts. */
  locationId: string
  /** Free-text notes the player keeps about this NPC. */
  notes: string
}

export function createNpc(name: string, locationId: string, id: string = crypto.randomUUID()): Npc {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('An NPC needs a name.')
  return { id, name: trimmed, locationId, notes: '' }
}

export const npcsAt = (npcs: readonly Npc[], locationId: string | null | undefined): Npc[] =>
  locationId ? npcs.filter((n) => n.locationId === locationId) : []

export const removeNpc = (npcs: readonly Npc[], id: string): Npc[] => npcs.filter((n) => n.id !== id)

/** Applies a change to one NPC; returns the same array when the id is unknown or nothing changed. */
export function updateNpc(npcs: Npc[], id: string, change: Partial<Omit<Npc, 'id'>>): Npc[] {
  let changed = false
  const next = npcs.map((n) => {
    if (n.id !== id) return n
    const updated = { ...n, ...change }
    if ((Object.keys(change) as (keyof typeof change)[]).every((k) => updated[k] === n[k])) return n
    changed = true
    return updated
  })
  return changed ? next : npcs
}
