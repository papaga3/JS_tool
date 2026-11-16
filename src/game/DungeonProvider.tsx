import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { DungeonContext, type DungeonContextValue } from './DungeonContext'
import { usePersistence } from '../storage/usePersistence'
import { EMPTY_DUNGEONS, loadDungeonsState, saveDungeonsState, type DungeonsState } from '../storage/dungeonSave'

/**
 * Holds every dungeon found and the running expedition; saved in slot `dungeons`. Changes are computed (with their
 * dice) in event handlers from `latest()` and stored whole with `set`, so a StrictMode re-run can't reroll.
 */
export default function DungeonProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DungeonsState>(EMPTY_DUNGEONS)
  const ref = useRef(state)
  useEffect(() => {
    ref.current = state
  })
  usePersistence({
    value: state,
    load: loadDungeonsState,
    save: saveDungeonsState,
    restore: (s) => {
      ref.current = s
      setState(s)
    },
    label: 'dungeons',
  })
  const set = useCallback((next: DungeonsState) => {
    ref.current = next
    setState(next)
  }, [])
  const latest = useCallback(() => ref.current, [])
  const resetDungeons = useCallback(() => set(EMPTY_DUNGEONS), [set])
  const value = useMemo<DungeonContextValue>(() => {
    const expedition = state.expedition
    return {
      state,
      current: expedition ? (state.dungeons[expedition.dungeonId] ?? null) : null,
      expedition,
      set,
      latest,
      resetDungeons,
    }
  }, [state, set, latest, resetDungeons])
  return <DungeonContext.Provider value={value}>{children}</DungeonContext.Provider>
}
