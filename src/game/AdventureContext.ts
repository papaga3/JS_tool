import { createContext, useContext } from 'react'
import type { Adventure, AdventureState, EndOptions } from '../rules/adventure'
import type { CityInput } from '../rules/city'

export type AdventureContextValue = {
  /** The running adventure, the hero's city and the last end-of-adventure log. */
  state: AdventureState
  /** Starts an adventure (`firstCity` sets the city for a first urban adventure). */
  startAdventure: (adventure: Adventure, firstCity?: CityInput) => void
  /** Ends the running adventure: heat check after urban, maybe a new city after wilderness. XP is the caller's job. */
  endAdventure: (options: EndOptions) => void
  /** Sets the current city's heat (DM's discretion). */
  setHeat: (heat: number) => void
  /** Forgets the running adventure and the city (e.g. a new character). */
  resetAdventures: () => void
}

export const AdventureContext = createContext<AdventureContextValue | null>(null)

/** Access adventure state. Must be used inside <AdventureProvider>. */
export function useAdventure(): AdventureContextValue {
  const value = useContext(AdventureContext)
  if (!value) throw new Error('useAdventure must be used inside <AdventureProvider>')
  return value
}
