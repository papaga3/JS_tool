import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { GameSessionContext, type GameSessionContextValue } from './GameSessionContext'
import { useAdventure } from './AdventureContext'
import { useNpcs } from './NpcContext'
import { usePlayer } from './PlayerContext'
import { useWorld } from './WorldContext'
import { useDungeons } from './DungeonContext'
import { isRemovableSource } from './player'
import { clearFight } from '../storage/fightSave'
import { saveStore } from '../storage/store'
import { DEFAULT_START_TOWN } from '../rules/world'

/**
 * One place that knows everything a game holds, so a new character really is a new game (user, 2026-11-14).
 * Must sit inside the Player, Adventure, Npc, World and Dungeon providers. Saved state is reset through those providers
 * (their autosave then overwrites the old save); local view state through `gameId`.
 */
export default function GameSessionProvider({ children }: { children: ReactNode }) {
  const [gameId, setGameId] = useState(0)
  const { updatePlayer } = usePlayer()
  const { resetAdventures } = useAdventure()
  const { resetNpcs } = useNpcs()
  const { newWorld } = useWorld()
  const { resetDungeons } = useDungeons()

  const newGame = useCallback((options?: { townName?: string }) => {
    const townName = options?.townName?.trim() || DEFAULT_START_TOWN
    const townCityId = crypto.randomUUID()
    // Player-applied effects go; rule-driven ones (encumbered) are re-derived from the new sheet.
    updatePlayer((p) => ({ ...p, statusEffects: p.statusEffects.filter((e) => !isRemovableSource(e.source)) }))
    // The adventure (with its plot, scenes and Defy Death count), every city and every NPC: no XP.
    resetAdventures({ id: townCityId, name: townName })
    resetNpcs()
    // A new world map (new seed) with the start town at its centre.
    newWorld({ townName, townCityId })
    // Every dungeon found and the running expedition belong to the old world.
    resetDungeons()
    // A fight in progress (its own save slot) belongs to the old game.
    void clearFight(saveStore)
    setGameId((n) => n + 1)
  }, [updatePlayer, resetAdventures, resetNpcs, newWorld, resetDungeons])

  const value = useMemo<GameSessionContextValue>(() => ({ gameId, newGame }), [gameId, newGame])
  return <GameSessionContext.Provider value={value}>{children}</GameSessionContext.Provider>
}
