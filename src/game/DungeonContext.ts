import { createContext, useContext } from 'react'
import type { DungeonState } from '../rules/dungeon'
import type { Expedition } from '../rules/dungeonTurns'
import type { DungeonsState } from '../storage/dungeonSave'

export type DungeonContextValue = {
  state: DungeonsState
  /** The dungeon of the running expedition, or null. */
  current: DungeonState | null
  expedition: Expedition | null
  /**
   * Replaces the state with the result of a pure change. Dice must be rolled by the caller (in the event
   * handler) and the result passed in: never roll inside this (StrictMode may run updaters twice).
   */
  set: (next: DungeonsState) => void
  /** The latest state (for handlers that roll dice and then set). */
  latest: () => DungeonsState
  /** Forgets every dungeon (a new game). */
  resetDungeons: () => void
}

export const DungeonContext = createContext<DungeonContextValue | null>(null)

/** Must be used inside <DungeonProvider>. */
export function useDungeons(): DungeonContextValue {
  const v = useContext(DungeonContext)
  if (!v) throw new Error('useDungeons must be used inside <DungeonProvider>')
  return v
}
