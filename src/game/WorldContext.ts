import { createContext, useContext } from 'react'
import type { Hex } from '../rules/hex'
import type { WorldState } from '../rules/world'

export type WorldContextValue = {
  /** Null until the saved world has loaded (or a new one is made). */
  world: WorldState | null
  /** A brand-new world (new game): seed, map size from flags.json, the start town at the origin. */
  newWorld: (options: { townName?: string; townCityId?: string }) => void
  /** DM tool: generates terrain within `radius` of `center` (already generated hexes never change). */
  revealArea: (center: Hex, radius: number) => void
  /** Replaces the world with a pure change (no dice inside `change`). */
  updateWorld: (change: (w: WorldState) => WorldState) => void
}

export const WorldContext = createContext<WorldContextValue | null>(null)

/** Access the world map. Must be used inside <WorldProvider>. */
export function useWorld(): WorldContextValue {
  const value = useContext(WorldContext)
  if (!value) throw new Error('useWorld must be used inside <WorldProvider>')
  return value
}
