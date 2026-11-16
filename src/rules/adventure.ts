import { revealAfterInvestigation, type Plot, type UrbanData } from './plots'
import { emptyScenes, ensureFightDifficulty, resolveScene, type SceneResolution, type SceneState } from './scenes'
import { findChallenge } from './challenges'
import { rollDie } from './dice'
import type { Rng } from './dice'
import { clampThreat, rollThreatOptions, type ThreatOptions } from './threat'
import { TREASURE_CATEGORIES } from './monsters'
import { decayCityHeat, newCity, rollHeatCheck, sameCityName, setCityHeat, type City, type CityInput } from './city'

/** The three Scarlet Heroes adventure types (user, 2026-11-13). */
export const ADVENTURE_TYPES = ['urban', 'dungeon', 'wilderness'] as const
export type AdventureType = (typeof ADVENTURE_TYPES)[number]

/** Names and one-line descriptions (our own words). */
export const ADVENTURE_TYPE_INFO: Record<AdventureType, { name: string; description: string }> = {
  urban: {
    name: 'Urban',
    description: 'An investigation in a town or city: follow leads and race a rival to their goal.',
  },
  dungeon: {
    name: 'Dungeon',
    description: 'Delve into a ruin, cave or lair, one notable location at a time.',
  },
  wilderness: {
    name: 'Wilderness',
    description: 'Travel the wild lands hex by hex, meeting whatever lives there.',
  },
}

/** XP the hero gains for each completed adventure (user rule: SH's 1 XP per adventure). */
export const ADVENTURE_XP_REWARD = 1

/** Which of the two offered threat levels the player picked. */
export type ThreatChoice = 'level' | 'random'

export type Adventure = {
  id: string
  type: AdventureType
  /** The adventure's threat level T (≥ 1). */
  threat: number
  threatChoice: ThreatChoice
  /** The hero's level when the adventure began. */
  heroLevel: number
  /** ISO timestamp. */
  startedAt: string
  /** Urban adventures: the city it takes place in. */
  cityId?: string
  /** Urban adventures: the plot drawn when it started (plots.ts). */
  plot?: Plot
  /** Urban adventures: the Victory Point race and the scenes played (scenes.ts). Missing = not started. */
  scenes?: SceneState
  /** Dungeon adventures (an expedition): the dungeon's id (its world hex key; dungeon.ts). */
  dungeonId?: string
}

export const isAdventureType = (v: unknown): v is AdventureType =>
  typeof v === 'string' && (ADVENTURE_TYPES as readonly string[]).includes(v)

/** The two threat options shown on the "new adventure" screen (rolled once per opening). */
export function newAdventureOptions(heroLevel: number, rng?: Rng): ThreatOptions {
  return rollThreatOptions(heroLevel, rng)
}

/** Starts an adventure of the chosen type with the chosen threat option. */
export function createAdventure(
  type: AdventureType,
  options: ThreatOptions,
  choice: ThreatChoice,
  heroLevel: number,
  now: Date = new Date(),
): Adventure {
  return {
    id: crypto.randomUUID(),
    type,
    threat: clampThreat(choice === 'level' ? options.byLevel : options.random.threat),
    threatChoice: choice,
    heroLevel,
    startedAt: now.toISOString(),
  }
}

/** The hero's XP after completing an adventure. */
export const xpAfterAdventure = (xp: number): number => xp + ADVENTURE_XP_REWARD

/**
 * The treasure for a successfully completed urban adventure (user, 2026-11-15): G(hero level), within
 * G1–G10. Only the code for now: the G tables come with the treasure system.
 */
export function urbanTreasureReward(heroLevel: number): string {
  const level = Math.min(TREASURE_CATEGORIES.G.max, Math.max(1, Math.floor(heroLevel) || 1))
  return `G${level}`
}

/**
 * Everything about adventuring that is saved: the running adventure, every city the hero has been to
 * (persistent, for the future world map) and where the hero is.
 */
export type AdventureState = {
  current: Adventure | null
  /** Every known city, in the order they were found. */
  cities: City[]
  /** The city the hero is in or near (urban adventures happen here); null until one is named. */
  currentCityId: string | null
  /** True after a failed heat check: no urban adventures until a wilderness adventure reaches another city. */
  mustLeave: boolean
  /** The last end-of-adventure messages (heat check, decay, arrival), for display. */
  lastLog: string | null
  /** Defy Death rolls made in the current adventure (sets the die: d4, d6…; defyDeath.ts). Reset when it ends. */
  defyDeathCount: number
}

export const EMPTY_ADVENTURE_STATE: AdventureState = {
  current: null,
  cities: [],
  currentCityId: null,
  mustLeave: false,
  lastLog: null,
  defyDeathCount: 0,
}

/**
 * The state of a new game: the start town (Kau unless renamed; a metropolis on the world map) is the one known
 * city and the hero is in it (user, 2026-11-15). Base heat 0.
 */
export function startingAdventureState(town: { id: string; name: string }): AdventureState {
  const city = newCity({ name: town.name.trim() || 'Kau', heat: 0 }, town.id)
  return { ...EMPTY_ADVENTURE_STATE, cities: [city], currentCityId: city.id }
}

/**
 * Adds a city found on the world map (a village, town or metropolis; its mood sets the base heat). A city with
 * this id already known is kept.
 */
export function registerCity(state: AdventureState, city: { id: string; name: string; baseHeat: number }): AdventureState {
  if (state.cities.some((c) => c.id === city.id)) return state
  return { ...state, cities: [...state.cities, newCity({ name: city.name, heat: city.baseHeat }, city.id)] }
}

/** The hero is now in this known city (respawning in the start town after a sinking). */
export function moveToCity(state: AdventureState, cityId: string): AdventureState {
  if (!state.cities.some((c) => c.id === cityId) || state.currentCityId === cityId) return state
  return { ...state, currentCityId: cityId, mustLeave: false }
}

export const findCity = (state: AdventureState, id: string | null | undefined): City | null =>
  (id && state.cities.find((c) => c.id === id)) || null

export const currentCity = (state: AdventureState): City | null => findCity(state, state.currentCityId)

/** Why an adventure of this type can't start now, or null if it can. */
export function startProblem(state: AdventureState, type: AdventureType): string | null {
  if (state.current) return 'An adventure is already running.'
  if (type === 'urban' && state.mustLeave) {
    const name = currentCity(state)?.name ?? 'the city'
    return `The heat drove you out of ${name}. Travel to another city with a wilderness adventure first.`
  }
  return null
}

/** Adds a city, or returns the known one with the same name (its heat is kept). */
function addCity(cities: City[], input: CityInput): { cities: City[]; city: City; isNew: boolean } {
  const known = cities.find((c) => sameCityName(c.name, input.name))
  if (known) return { cities, city: known, isNew: false }
  const city = newCity(input)
  return { cities: [...cities, city], city, isNew: true }
}

/**
 * Starts an adventure. An urban adventure takes place in the current city: `firstCity` (name and base
 * heat) sets it when there is none yet. Throws if the adventure can't start (the UI checks startProblem).
 */
export function beginAdventure(state: AdventureState, adventure: Adventure, firstCity?: CityInput): AdventureState {
  const problem = startProblem(state, adventure.type)
  if (problem) throw new Error(problem)
  // A new adventure starts with a fresh Defy Death die (d4).
  if (adventure.type !== 'urban') return { ...state, current: adventure, lastLog: null, defyDeathCount: 0 }
  let { cities } = state
  let city = currentCity(state)
  if (!city) {
    if (!firstCity?.name.trim()) throw new Error('An urban adventure needs a city name.')
    ;({ cities, city } = addCity(cities, firstCity))
  }
  return {
    ...state,
    cities,
    currentCityId: city.id,
    current: { ...adventure, cityId: city.id },
    lastLog: null,
    defyDeathCount: 0,
  }
}

/** Changes the current city's heat (DM's discretion, set by hand). */
export function changeHeat(state: AdventureState, heat: number): AdventureState {
  const city = currentCity(state)
  if (!city) return state
  const next = setCityHeat(city, heat)
  return next === city ? state : { ...state, cities: state.cities.map((c) => (c.id === city.id ? next : c)) }
}

/** Where a completed wilderness adventure ended. */
export type Destination =
  | { kind: 'stay' }
  /** A city the hero already knows (not the current one). */
  | { kind: 'known'; cityId: string }
  | { kind: 'new'; city: CityInput }

export type EndOptions = {
  /** Completed (the caller adds XP) or abandoned. Both end the adventure. */
  completed: boolean
  /** After a completed wilderness adventure: where the journey ended (default: stay). */
  destination?: Destination
  /** Treasure the hero gained (a code such as "G3"; `urbanTreasureReward`), shown in the end log. */
  treasure?: string | null
}

/**
 * Ends the running adventure:
 * 1. After an **urban** adventure (completed or abandoned), the heat check in its city: 1d10 < heat →
 *    the hero must leave.
 * 2. **Heat decays by 1** in every city where the adventure did *not* take place (all of them after a
 *    dungeon or wilderness adventure), down to each city's base heat.
 * 3. After a **completed wilderness** adventure the hero may arrive in another known city or a new one
 *    (at its base heat), which lifts "must leave".
 */
export function finishAdventure(state: AdventureState, options: EndOptions, rng?: Rng): AdventureState {
  const adventure = state.current
  if (!adventure) return state
  const logs: string[] = []
  if (options.completed && options.treasure) logs.push(`Treasure gained: ${options.treasure}.`)
  let { mustLeave, currentCityId } = state
  const here = adventure.type === 'urban' ? findCity(state, adventure.cityId) : null

  if (here) {
    const check = rollHeatCheck(here, rng)
    mustLeave = check.mustLeave
    logs.push(check.log)
  }

  const cooled: string[] = []
  let cities = state.cities.map((c) => {
    if (c.id === here?.id) return c
    const next = decayCityHeat(c)
    if (next !== c) cooled.push(`${next.name} ${next.heat}`)
    return next
  })
  if (cooled.length) logs.push(`Heat cools elsewhere: ${cooled.join(', ')}.`)

  const dest = options.destination
  if (adventure.type === 'wilderness' && options.completed && dest && dest.kind !== 'stay') {
    let arrived: City | null = null
    if (dest.kind === 'known') {
      arrived = cities.find((c) => c.id === dest.cityId) ?? null
    } else if (dest.city.name.trim()) {
      const added = addCity(cities, dest.city)
      cities = added.cities
      arrived = added.city
    }
    if (arrived && arrived.id !== state.currentCityId) {
      currentCityId = arrived.id
      mustLeave = false
      logs.push(`You arrive in ${arrived.name} (heat ${arrived.heat}).`)
    }
  }

  return {
    current: null,
    cities,
    currentCityId,
    mustLeave,
    lastLog: logs.length ? logs.join(' ') : null,
    defyDeathCount: 0, // the Defy Death die resets with the adventure (user)
  }
}

/** Changes the running adventure's plot (no-op without one). */
export function updatePlot(state: AdventureState, change: (plot: Plot) => Plot): AdventureState {
  const plot = state.current?.plot
  if (!state.current || !plot) return state
  const next = change(plot)
  return next === plot ? state : { ...state, current: { ...state.current, plot: next } }
}

/** The running urban adventure's scenes (empty until the first scene). */
export const adventureScenes = (adventure: Adventure | null): SceneState => adventure?.scenes ?? emptyScenes()

/**
 * Changes the running urban adventure's scenes with a pure function (no-op otherwise). If that brings up a
 * fight, its difficulty is rolled with `rng` (1d8 + ⌊T/2⌋, the adventure's threat).
 */
export function updateScenes(
  state: AdventureState,
  change: (scenes: SceneState) => SceneState,
  rng?: Rng,
): AdventureState {
  const current = state.current
  if (current?.type !== 'urban') return state
  const before = adventureScenes(current)
  const next = ensureFightDifficulty(change(before), current.threat, rng)
  return next === before ? state : { ...state, current: { ...current, scenes: next } }
}

/**
 * Resolves the current urban scene (scenes.ts `resolveScene`). A won Investigation scene also reveals the
 * plot's hidden people and facts (plots.ts `revealAfterInvestigation`).
 */
export function resolveUrbanScene(
  state: AdventureState,
  success: boolean,
  data: UrbanData,
  rng?: Rng,
  extra?: SceneResolution,
): AdventureState {
  const current = state.current
  const scene = current?.type === 'urban' ? adventureScenes(current).active : null
  if (!current || !scene) return state
  // "Outmaneuver an official": afterwards, 1d2: on 1 the city's heat rises by 1.
  let heated = state
  const notes = [...(extra?.notes ?? [])]
  if (findChallenge(scene.challenge.key)?.heatOnD2) {
    const die = rollDie(2, rng)
    const city = findCity(state, current.cityId)
    if (die === 1 && city && city.id === state.currentCityId) heated = changeHeat(state, city.heat + 1)
    notes.push(`Heat: 1d2 = ${die}${die === 1 && city ? `: ${city.name} heat +1 (now ${city.heat + 1})` : ': no change'}`)
  }
  const next = updateScenes(heated, (s) => resolveScene(s, success, rng, { ...extra, notes }), rng)
  if (!success || scene.type !== 'investigation') return next
  return updatePlot(next, (p) => revealAfterInvestigation(p, data))
}

/** Defy Death is only possible during an adventure (user). */
export const canDefyDeath = (state: AdventureState): boolean => state.current !== null

/** One more Defy Death this adventure (the next one uses a bigger die). No-op outside an adventure. */
export const recordDefyDeath = (state: AdventureState): AdventureState =>
  canDefyDeath(state) ? { ...state, defyDeathCount: state.defyDeathCount + 1 } : state
