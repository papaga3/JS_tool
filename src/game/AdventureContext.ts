import { createContext, useContext } from 'react'
import type { Adventure, AdventureState, EndOptions } from '../rules/adventure'
import type { CityInput } from '../rules/city'
import type { Plot } from '../rules/plots'
import type { SceneResolution, SceneType } from '../rules/scenes'
import type { ChallengeKind } from '../rules/challenges'

export type AdventureContextValue = {
  /** The running adventure, the hero's city and the last end-of-adventure log. */
  state: AdventureState
  /** Starts an adventure (`firstCity` sets the city for a first urban adventure). */
  startAdventure: (adventure: Adventure, firstCity?: CityInput) => void
  /** Ends the running adventure: heat check after urban, maybe a new city after wilderness. XP is the caller's job. */
  endAdventure: (options: EndOptions) => void
  /** The hero is now in this known city (respawn in the start town). */
  moveToCity: (cityId: string) => void
  /** Adds a city found on the world map (village and up). */
  registerCity: (city: { id: string; name: string; baseHeat: number }) => void
  /** Sets the current city's heat (DM's discretion). */
  setHeat: (heat: number) => void
  /** Changes the running urban adventure's plot with a pure function (plots.ts). */
  updatePlot: (change: (plot: Plot) => Plot) => void
  /** Urban scenes (scenes.ts): start one, call it off, resolve it (rolls the opponent's progress die). */
  startScene: (type: SceneType) => void
  cancelScene: () => void
  chooseChallenge: (challenge: ChallengeKind) => void
  /** The challenge's actor (an NPC id) and name for the log. */
  setChallengeActor: (npcId: string, name: string) => void
  /** A failed check that means a fight (infiltrate, tail). */
  checkFailedIntoFight: (notes: string[]) => void
  /** The current step was won and more remain: go on to the next one. */
  advanceChallenge: (notes: string[]) => void
  /** Plunder's choice: the harder check or the fight. */
  chooseApproach: (kind: ChallengeKind) => void
  /** Bribe gone wrong: play a Conflict scene now. */
  startNestedConflict: () => void
  /** `extra`: the challenge's log lines and whether a lost fight captured the hero. */
  resolveScene: (success: boolean, extra?: SceneResolution) => void
  /** Rest between scenes: the opponent gains 1 VP (the caller restores HP and spells). */
  restBetweenScenes: () => void
  /** Counts a Defy Death in this adventure (the next one uses a bigger die). */
  recordDefyDeath: () => void
  /**
   * Forgets the running adventure and every city (e.g. a new character). With `startTown`, the new game's
   * start town becomes the one known city and the hero is in it.
   */
  resetAdventures: (startTown?: { id: string; name: string }) => void
}

export const AdventureContext = createContext<AdventureContextValue | null>(null)

/** Access adventure state. Must be used inside <AdventureProvider>. */
export function useAdventure(): AdventureContextValue {
  const value = useContext(AdventureContext)
  if (!value) throw new Error('useAdventure must be used inside <AdventureProvider>')
  return value
}
