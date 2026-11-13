import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { AdventureContext, type AdventureContextValue } from './AdventureContext'
import { usePersistence } from '../storage/usePersistence'
import { loadAdventureState, saveAdventureState } from '../storage/adventureSave'
import {
  beginAdventure,
  changeHeat,
  EMPTY_ADVENTURE_STATE,
  finishAdventure,
  type Adventure,
  type AdventureState,
  type EndOptions,
} from '../rules/adventure'
import type { CityInput } from '../rules/city'

/** Holds adventure state (running adventure, city and heat) for the app; saved in slot `adventure`. */
export default function AdventureProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AdventureState>(EMPTY_ADVENTURE_STATE)

  const startAdventure = useCallback(
    (adventure: Adventure, firstCity?: CityInput) =>
      setState((s) => {
        try {
          return beginAdventure(s, adventure, firstCity)
        } catch (err) {
          console.error(err) // the menu checks startProblem first, so this shouldn't happen
          return s
        }
      }),
    [],
  )
  // The heat die's random number is drawn here, outside the state updater, so a re-run of the
  // updater (StrictMode) gives the same roll.
  const endAdventure = useCallback((options: EndOptions) => {
    const r = Math.random()
    setState((s) => finishAdventure(s, options, () => r))
  }, [])
  const setHeat = useCallback((heat: number) => setState((s) => changeHeat(s, heat)), [])
  const resetAdventures = useCallback(() => setState(EMPTY_ADVENTURE_STATE), [])

  usePersistence({
    value: state,
    load: loadAdventureState,
    save: saveAdventureState,
    restore: setState,
    label: 'adventure',
  })

  const value = useMemo<AdventureContextValue>(
    () => ({ state, startAdventure, endAdventure, setHeat, resetAdventures }),
    [state, startAdventure, endAdventure, setHeat, resetAdventures],
  )
  return <AdventureContext.Provider value={value}>{children}</AdventureContext.Provider>
}
