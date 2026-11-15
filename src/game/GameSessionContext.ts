import { createContext, useContext } from 'react'

export type GameSessionContextValue = {
  /**
   * Changes on every new game. Views key their local state on it (`key={gameId}`) so logs, dice history,
   * open menus, selections and fights from the old game are dropped.
   */
  gameId: number
  /**
   * Starts a new game (a new character was created): forgets the adventure, cities, NPCs and player-applied
   * status effects, and remounts the views keyed on `gameId`. The character itself is set by the sheet.
   * UI preferences (window layout, the ability modifier table) are kept. A new world map is made with the
   * start town (`townName`, default Kau) at its centre; that town is the one known city.
   */
  newGame: (options?: { townName?: string }) => void
}

export const GameSessionContext = createContext<GameSessionContextValue | null>(null)

/** Access the game session. Must be used inside <GameSessionProvider>. */
export function useGameSession(): GameSessionContextValue {
  const value = useContext(GameSessionContext)
  if (!value) throw new Error('useGameSession must be used inside <GameSessionProvider>')
  return value
}
