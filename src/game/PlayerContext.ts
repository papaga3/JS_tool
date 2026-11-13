import { createContext, useContext } from 'react'
import type { EffectInstanceOptions, EffectSource, Player } from './player'

export type PlayerContextValue = {
  player: Player
  /** Replace the player with a new value computed from the current one. */
  updatePlayer: (update: (player: Player) => Player) => void
  /** Applies one more instance of an effect (effects stack). */
  addStatusEffect: (key: string, source: EffectSource, options?: EffectInstanceOptions) => void
  /** Removes one effect instance by its id. */
  removeStatusEffect: (id: string) => void
  /** Removes every instance of an effect key (optionally only from one source). */
  clearStatusEffect: (key: string, source?: EffectSource) => void
}

export const PlayerContext = createContext<PlayerContextValue | null>(null)

/** Access the shared in-game player. Must be used inside <PlayerProvider>. */
export function usePlayer(): PlayerContextValue {
  const value = useContext(PlayerContext)
  if (!value) throw new Error('usePlayer must be used inside <PlayerProvider>')
  return value
}
