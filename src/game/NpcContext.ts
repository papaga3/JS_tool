import { createContext, useContext } from 'react'
import type { Npc } from '../rules/npc'

export type NpcContextValue = {
  /** Every NPC, in every location. Filter with `npcsAt`. */
  npcs: Npc[]
  /** Adds an NPC by name to a location (ignored if the name is blank). */
  addNpc: (name: string, locationId: string) => void
  /** Adds ready-made NPCs (from the UNE generator or a rival party). */
  addNpcs: (npcs: Npc[]) => void
  updateNpc: (id: string, change: Partial<Omit<Npc, 'id'>>) => void
  /** Removes an NPC and every relation other NPCs have to it. */
  removeNpc: (id: string) => void
  /** Forgets every NPC (e.g. a new character). */
  resetNpcs: () => void
}

export const NpcContext = createContext<NpcContextValue | null>(null)

/** Access NPC state. Must be used inside <NpcProvider>. */
export function useNpcs(): NpcContextValue {
  const value = useContext(NpcContext)
  if (!value) throw new Error('useNpcs must be used inside <NpcProvider>')
  return value
}
