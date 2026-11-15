import { describe, expect, it } from 'vitest'
import {
  ADVENTURE_TYPES,
  beginAdventure,
  changeHeat,
  createAdventure,
  currentCity,
  EMPTY_ADVENTURE_STATE,
  finishAdventure,
  newAdventureOptions,
  startProblem,
  urbanTreasureReward,
  xpAfterAdventure,
  type AdventureState,
} from './adventure'
import { readAdventureState } from '../storage/adventureSave'
import type { Rng } from './dice'

const d4Faces = (...faces: number[]): Rng => {
  let i = 0
  return () => (faces[i++] - 1) / 4
}

describe('adventures', () => {
  it('has the three types', () => {
    expect(ADVENTURE_TYPES).toEqual(['urban', 'dungeon', 'wilderness'])
  })

  it('pays a G(hero level) treasure for a won urban adventure, within G1–G10', () => {
    expect(urbanTreasureReward(1)).toBe('G1')
    expect(urbanTreasureReward(7)).toBe('G7')
    expect(urbanTreasureReward(10)).toBe('G10')
    expect(urbanTreasureReward(14)).toBe('G10')
    expect(urbanTreasureReward(0)).toBe('G1')
  })

  it('logs the treasure only when the adventure is completed', () => {
    const s = beginAdventure(
      EMPTY_ADVENTURE_STATE,
      createAdventure('urban', newAdventureOptions(3, d4Faces(1, 1)), 'level', 3),
      { name: 'Vel' },
    )
    const r = () => 0.99 // heat check passes
    expect(finishAdventure(s, { completed: true, treasure: 'G3' }, r).lastLog).toContain('Treasure gained: G3.')
    expect(finishAdventure(s, { completed: false, treasure: 'G3' }, r).lastLog ?? '').not.toContain('Treasure')
  })

  it('uses the picked threat option', () => {
    const options = newAdventureOptions(3, d4Faces(4, 2)) // level 3 or 3 + 2 = 5
    const now = new Date('2026-11-13T12:00:00Z')
    expect(createAdventure('urban', options, 'level', 3, now)).toMatchObject({
      type: 'urban',
      threat: 3,
      threatChoice: 'level',
      heroLevel: 3,
      startedAt: '2026-11-13T12:00:00.000Z',
    })
    expect(createAdventure('dungeon', options, 'random', 3, now).threat).toBe(5)
  })

  it('gives 1 XP per completed adventure', () => {
    expect(xpAfterAdventure(0)).toBe(1)
    expect(xpAfterAdventure(4)).toBe(5)
  })
})

describe('readAdventureState', () => {
  const adventure = {
    id: 'a',
    type: 'wilderness',
    threat: 2,
    threatChoice: 'random',
    heroLevel: 1,
    startedAt: '2026-11-13T12:00:00.000Z',
  }
  it('reads a saved adventure', () => {
    expect(readAdventureState({ version: 1, savedAt: '', data: { current: adventure } })).toEqual({
      ...EMPTY_ADVENTURE_STATE,
      current: adventure,
    })
  })

  it('drops damaged or newer saves', () => {
    expect(readAdventureState({ version: 1, data: { current: { ...adventure, type: 'space' } } })).toEqual(
      EMPTY_ADVENTURE_STATE,
    )
    expect(readAdventureState({ version: 1, data: { current: { ...adventure, threat: 0 } } })).toEqual(
      EMPTY_ADVENTURE_STATE,
    )
    expect(readAdventureState({ version: 3, data: { current: adventure } })).toBeNull()
    expect(readAdventureState('junk')).toBeNull()
  })
})

describe('adventure state: cities and heat', () => {
  const opts = newAdventureOptions(2, () => 0)
  const urban = () => createAdventure('urban', opts, 'level', 2)
  const dungeon = () => createAdventure('dungeon', opts, 'level', 2)
  const wild = () => createAdventure('wilderness', opts, 'level', 2)
  const d10 = (face: number) => () => (face - 1) / 10
  const heatOf = (s: AdventureState, name: string) => s.cities.find((c) => c.name === name)?.heat

  /** Karsk (current, heat 5) and Vel (heat 3, base 1). */
  const twoCities = (): AdventureState => ({
    ...EMPTY_ADVENTURE_STATE,
    cities: [
      { id: 'k', name: 'Karsk', heat: 5, baseHeat: 0 },
      { id: 'v', name: 'Vel', heat: 3, baseHeat: 1 },
    ],
    currentCityId: 'k',
  })

  it('names the first city (with its base heat) on the first urban adventure', () => {
    expect(() => beginAdventure(EMPTY_ADVENTURE_STATE, urban())).toThrow()
    const s = beginAdventure(EMPTY_ADVENTURE_STATE, urban(), { name: 'Karsk', heat: 2 })
    expect(s.cities).toMatchObject([{ name: 'Karsk', heat: 2, baseHeat: 2 }])
    expect(currentCity(s)?.name).toBe('Karsk')
    expect(s.current?.cityId).toBe(s.currentCityId)
    expect(startProblem(s, 'dungeon')).toMatch(/already running/)
  })

  it('rolls the heat check only after an urban adventure (completed or abandoned)', () => {
    const s = beginAdventure(twoCities(), urban())
    const stay = finishAdventure(s, { completed: true }, d10(5))
    expect(stay.mustLeave).toBe(false)
    expect(stay.current).toBeNull()
    const out = finishAdventure(s, { completed: false }, d10(4))
    expect(out.mustLeave).toBe(true)
    expect(out.lastLog).toMatch(/must leave/)
    expect(startProblem(out, 'urban')).toMatch(/Karsk/)
    expect(startProblem(out, 'dungeon')).toBeNull()

    const afterDungeon = finishAdventure(beginAdventure(twoCities(), dungeon()), { completed: true }, d10(1))
    expect(afterDungeon.mustLeave).toBe(false)
    expect(afterDungeon.lastLog).not.toMatch(/Heat check/)
  })

  it('cools every other city by 1 after an urban adventure (not below base)', () => {
    let s = finishAdventure(beginAdventure(twoCities(), urban()), { completed: true }, d10(10))
    expect(heatOf(s, 'Karsk')).toBe(5) // where it took place
    expect(heatOf(s, 'Vel')).toBe(2)
    s = finishAdventure(beginAdventure(s, urban()), { completed: true }, d10(10))
    s = finishAdventure(beginAdventure(s, urban()), { completed: true }, d10(10))
    expect(heatOf(s, 'Vel')).toBe(1) // base heat
  })

  it('cools every city after a dungeon or wilderness adventure', () => {
    const s = finishAdventure(beginAdventure(twoCities(), dungeon()), { completed: true })
    expect(heatOf(s, 'Karsk')).toBe(4)
    expect(heatOf(s, 'Vel')).toBe(2)
    expect(s.lastLog).toBe('Heat cools elsewhere: Karsk 4, Vel 2.')
    const w = finishAdventure(beginAdventure(twoCities(), wild()), { completed: false })
    expect(heatOf(w, 'Karsk')).toBe(4)
  })

  it('keeps cities and their heat when travelling', () => {
    const forcedOut = { ...twoCities(), mustLeave: true }
    const s = beginAdventure(forcedOut, wild())
    // Stay, abandon, or "new" city that is the current one: still must leave.
    expect(finishAdventure(s, { completed: true, destination: { kind: 'stay' } }).mustLeave).toBe(true)
    expect(finishAdventure(s, { completed: false, destination: { kind: 'known', cityId: 'v' } }).mustLeave).toBe(true)
    expect(finishAdventure(s, { completed: true, destination: { kind: 'new', city: { name: 'karsk' } } }).mustLeave).toBe(true)

    const toVel = finishAdventure(s, { completed: true, destination: { kind: 'known', cityId: 'v' } })
    expect(currentCity(toVel)?.name).toBe('Vel')
    expect(heatOf(toVel, 'Vel')).toBe(2) // cooled by the journey
    expect(toVel.mustLeave).toBe(false)
    expect(startProblem(toVel, 'urban')).toBeNull()

    const toNew = finishAdventure(s, { completed: true, destination: { kind: 'new', city: { name: 'Orm', heat: 3 } } })
    expect(toNew.cities.map((c) => c.name)).toEqual(['Karsk', 'Vel', 'Orm'])
    expect(currentCity(toNew)).toMatchObject({ name: 'Orm', heat: 3, baseHeat: 3 })
    expect(toNew.lastLog).toMatch(/You arrive in Orm \(heat 3\)/)

    // A "new" city with a known name is the known city (its heat is kept).
    const toVelByName = finishAdventure(s, { completed: true, destination: { kind: 'new', city: { name: 'VEL', heat: 9 } } })
    expect(toVelByName.cities).toHaveLength(2)
    expect(currentCity(toVelByName)?.name).toBe('Vel')
    expect(heatOf(toVelByName, 'Vel')).toBe(2)
  })

  it("changes only the current city's heat by hand", () => {
    const s = changeHeat(twoCities(), 7)
    expect(heatOf(s, 'Karsk')).toBe(7)
    expect(heatOf(s, 'Vel')).toBe(3)
    expect(changeHeat(EMPTY_ADVENTURE_STATE, 3)).toBe(EMPTY_ADVENTURE_STATE)
  })

  it('reads v2 saves and converts v1 saves', () => {
    const v2 = twoCities()
    expect(readAdventureState({ version: 2, data: v2 })).toEqual(v2)
    expect(readAdventureState({ version: 2, data: { ...v2, currentCityId: 'gone', mustLeave: true } })).toMatchObject({
      currentCityId: null,
      mustLeave: false,
    })
    expect(readAdventureState({ version: 1, data: { current: null } })).toEqual(EMPTY_ADVENTURE_STATE)
    const v1 = readAdventureState({
      version: 1,
      data: { current: { ...urbanSave, type: 'urban' }, city: { name: 'Vel', heat: 2, mustLeave: true } },
    })
    expect(v1?.cities).toEqual([{ id: 'city-1', name: 'Vel', heat: 2, baseHeat: 0 }])
    expect(v1?.currentCityId).toBe('city-1')
    expect(v1?.mustLeave).toBe(true)
    expect(v1?.current?.cityId).toBe('city-1')
  })
})

const urbanSave = {
  id: 'a',
  threat: 2,
  threatChoice: 'level',
  heroLevel: 2,
  startedAt: '2026-11-13T12:00:00.000Z',
}
