import { currentCity, findCity, type AdventureState } from './adventure'

/**
 * Where the hero is, for the location tab (the current city or dungeon map) and for placing NPCs.
 * - A running **dungeon** adventure: the dungeon itself (keyed by the adventure id).
 * - A running **urban** adventure: its city.
 * - Otherwise (no adventure, or a wilderness journey): the current city, if one has been named.
 */
export type LocationKind = 'city' | 'dungeon'

export type Location = {
  /** Stable key that NPCs are stored under: `city:<id>` or `dungeon:<adventure id>`. */
  id: string
  kind: LocationKind
  name: string
}

export const cityLocationId = (cityId: string): string => `city:${cityId}`
/** A dungeon's NPCs stay with the dungeon across expeditions: keyed by the dungeon (else the adventure). */
export const dungeonLocationId = (dungeonOrAdventureId: string): string => `dungeon:${dungeonOrAdventureId}`

export function currentLocation(state: AdventureState): Location | null {
  const adv = state.current
  if (adv?.type === 'dungeon') {
    return { id: dungeonLocationId(adv.dungeonId ?? adv.id), kind: 'dungeon', name: 'Dungeon' }
  }
  const city = (adv?.type === 'urban' && findCity(state, adv.cityId)) || currentCity(state)
  return city ? { id: cityLocationId(city.id), kind: 'city', name: city.name } : null
}
