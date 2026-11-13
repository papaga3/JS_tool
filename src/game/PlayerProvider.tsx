import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { PlayerContext, type PlayerContextValue } from './PlayerContext'
import { usePersistence } from '../storage/usePersistence'
import { loadPlayer, savePlayer } from '../storage/playerSave'
import {
  addStatusEffect as addEffect,
  clearStatusEffect as clearEffect,
  createPlayer,
  removeStatusEffect as removeEffect,
  type EffectInstanceOptions,
  type EffectSource,
  type Player,
} from './player'

/** Holds the in-game player as shared state for every component below it. */
export default function PlayerProvider({ children }: { children: ReactNode }) {
  const [player, setPlayer] = useState<Player>(createPlayer)

  const updatePlayer = useCallback((update: (p: Player) => Player) => setPlayer(update), [])
  const addStatusEffect = useCallback(
    (key: string, source: EffectSource, options?: EffectInstanceOptions) =>
      setPlayer((p) => addEffect(p, key, source, options)),
    [],
  )
  const removeStatusEffect = useCallback(
    (id: string) => setPlayer((p) => removeEffect(p, id)),
    [],
  )
  const clearStatusEffect = useCallback(
    (key: string, source?: EffectSource) => setPlayer((p) => clearEffect(p, key, source)),
    [],
  )

  // Save status effects and restore them on start. Rule-driven ones (encumbrance) aren't saved;
  // the restored list is merged with whatever the rules have already applied.
  const restorePlayer = useCallback(
    (saved: Player) =>
      setPlayer((p) => ({
        ...p,
        statusEffects: [
          ...p.statusEffects.filter((e) => e.source === 'encumbrance'),
          ...saved.statusEffects,
        ],
      })),
    [],
  )
  usePersistence({
    value: player,
    load: loadPlayer,
    save: savePlayer,
    restore: restorePlayer,
    label: 'player',
  })

  const value = useMemo<PlayerContextValue>(
    () => ({ player, updatePlayer, addStatusEffect, removeStatusEffect, clearStatusEffect }),
    [player, updatePlayer, addStatusEffect, removeStatusEffect, clearStatusEffect],
  )

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>
}
