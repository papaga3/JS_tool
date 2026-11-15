import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { AdventureContext, type AdventureContextValue } from './AdventureContext'
import { usePersistence } from '../storage/usePersistence'
import { loadAdventureState, saveAdventureState } from '../storage/adventureSave'
import {
  beginAdventure,
  changeHeat,
  EMPTY_ADVENTURE_STATE,
  finishAdventure,
  recordDefyDeath as recordDefyDeathRule,
  resolveUrbanScene,
  startingAdventureState,
  registerCity as registerCityRule,
  moveToCity as moveToCityRule,
  updateScenes,
  updatePlot as updatePlotRule,
  type Adventure,
  type AdventureState,
  type EndOptions,
} from '../rules/adventure'
import type { CityInput } from '../rules/city'
import type { Plot } from '../rules/plots'
import * as scenes from '../rules/scenes'
import { urbanData } from '../data/urbanData'
import type { ChallengeKind } from '../rules/challenges'

/** A handful of random numbers, drawn outside a state updater. */
const predraw = () => Array.from({ length: 8 }, () => Math.random())
/** Replays pre-drawn numbers (a fresh sequence each time the updater runs). */
const replay = (rs: number[]) => {
  let i = 0
  return () => rs[i++ % rs.length]
}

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
  const moveToCity = useCallback((cityId: string) => setState((s) => moveToCityRule(s, cityId)), [])
  const registerCity = useCallback(
    (city: { id: string; name: string; baseHeat: number }) => setState((s) => registerCityRule(s, city)),
    [],
  )
  const setHeat = useCallback((heat: number) => setState((s) => changeHeat(s, heat)), [])
  const resetAdventures = useCallback(
    (startTown?: { id: string; name: string }) =>
      setState(startTown ? startingAdventureState(startTown) : EMPTY_ADVENTURE_STATE),
    [],
  )
  // `change` must be pure (no dice): StrictMode may run the updater twice.
  const updatePlot = useCallback((change: (plot: Plot) => Plot) => setState((s) => updatePlotRule(s, change)), [])

  // Scene changes may roll dice (challenge draws, fight difficulty): they are drawn here and replayed in
  // the updater, so a StrictMode re-run gets the same rolls.
  const changeScenes = useCallback((change: (sc: scenes.SceneState, rng: () => number) => scenes.SceneState) => {
    const rs = predraw()
    setState((s) => {
      const rng = replay(rs)
      return updateScenes(s, (sc) => change(sc, rng), rng)
    })
  }, [])
  const draw = (rng: () => number) => ({ locations: urbanData().locations, rng })
  const startScene = useCallback(
    (type: scenes.SceneType) => changeScenes((sc, rng) => scenes.startScene(sc, type, draw(rng))),
    [changeScenes],
  )
  const startNestedConflict = useCallback(
    () => changeScenes((sc, rng) => scenes.startNestedConflict(sc, draw(rng))),
    [changeScenes],
  )
  const setChallengeActor = useCallback(
    (npcId: string, name: string) => changeScenes((sc) => scenes.setChallengeActor(sc, npcId, name)),
    [changeScenes],
  )
  const checkFailedIntoFight = useCallback(
    (notes: string[]) => changeScenes((sc) => scenes.checkFailedIntoFight(sc, notes)),
    [changeScenes],
  )
  const chooseApproach = useCallback(
    (kind: ChallengeKind) => changeScenes((sc) => scenes.chooseApproach(sc, kind)),
    [changeScenes],
  )
  const cancelScene = useCallback(() => changeScenes(scenes.cancelScene), [changeScenes])
  // The progress die's random number is drawn here, outside the updater (StrictMode).
  const chooseChallenge = useCallback(
    (challenge: ChallengeKind) => changeScenes((sc) => scenes.chooseChallenge(sc, challenge)),
    [changeScenes],
  )
  const resolveScene = useCallback((success: boolean, extra?: scenes.SceneResolution) => {
    const rs = predraw()
    setState((s) => resolveUrbanScene(s, success, urbanData(), replay(rs), extra))
  }, [])
  const advanceChallenge = useCallback(
    (notes: string[]) => changeScenes((sc) => scenes.advanceChallenge(sc, notes)),
    [changeScenes],
  )
  const restBetweenScenes = useCallback(() => changeScenes(scenes.restBetweenScenes), [changeScenes])

  const recordDefyDeath = useCallback(() => setState(recordDefyDeathRule), [])

  usePersistence({
    value: state,
    load: loadAdventureState,
    save: saveAdventureState,
    restore: setState,
    label: 'adventure',
  })

  const value = useMemo<AdventureContextValue>(
    () => ({
      state,
      startAdventure,
      endAdventure,
      registerCity,
      moveToCity,
      setHeat,
      updatePlot,
      startScene,
      cancelScene,
      chooseChallenge,
      setChallengeActor,
      checkFailedIntoFight,
      advanceChallenge,
      chooseApproach,
      startNestedConflict,
      resolveScene,
      restBetweenScenes,
      recordDefyDeath,
      resetAdventures,
    }),
    [state, startAdventure, endAdventure, registerCity, moveToCity, setHeat, updatePlot, startScene, cancelScene, chooseChallenge, setChallengeActor, checkFailedIntoFight, advanceChallenge, chooseApproach, startNestedConflict, resolveScene, restBetweenScenes, recordDefyDeath, resetAdventures],
  )
  return <AdventureContext.Provider value={value}>{children}</AdventureContext.Provider>
}
