import { describe, expect, it } from 'vitest'
import { createNpc, npcsAt, removeNpc, updateNpc } from './npc'
import { currentLocation } from './location'
import { EMPTY_ADVENTURE_STATE, type Adventure, type AdventureState } from './adventure'
import { clampRect, defaultRect, MIN_VISIBLE, MIN_WINDOW_WIDTH } from './windowRect'

const adv = (type: Adventure['type'], cityId?: string): Adventure => ({
  id: 'a1',
  type,
  threat: 3,
  threatChoice: 'level',
  heroLevel: 3,
  startedAt: '2026-11-13T00:00:00Z',
  ...(cityId ? { cityId } : {}),
})
const withCities: AdventureState = {
  ...EMPTY_ADVENTURE_STATE,
  cities: [
    { id: 'c1', name: 'Ashport', heat: 0, baseHeat: 0 },
    { id: 'c2', name: 'Vel', heat: 2, baseHeat: 1 },
  ],
  currentCityId: 'c2',
}

describe('NPCs', () => {
  it('creates, filters by location, updates and removes', () => {
    const a = createNpc('  Mira the fence ', 'city:c1', 'n1')
    const b = createNpc('Old Tam', 'city:c2', 'n2')
    expect(a).toMatchObject({ id: 'n1', name: 'Mira the fence', locationId: 'city:c1', notes: '', profile: null, relationship: 'neutral', relations: [] })
    const all = [a, b]
    expect(npcsAt(all, 'city:c2')).toEqual([b])
    expect(npcsAt(all, null)).toEqual([])
    expect(updateNpc(all, 'n1', { notes: 'owes me' })[0].notes).toBe('owes me')
    expect(updateNpc(all, 'n1', { notes: '' })).toBe(all)
    expect(updateNpc(all, 'zz', { notes: 'x' })).toBe(all)
    expect(removeNpc(all, 'n1')).toEqual([b])
  })
  it('removing an NPC drops relations to it', () => {
    const a = createNpc('A', 'city:c1', 'a', { relations: [{ npcId: 'b', relationship: 'hostile', mood: 'guarded' }] })
    const b = createNpc('B', 'city:c1', 'b')
    expect(removeNpc([a, b], 'b')).toEqual([{ ...a, relations: [] }])
  })
  it('needs a name', () => {
    expect(() => createNpc('  ', 'city:c1')).toThrow()
  })
})

describe('currentLocation', () => {
  it('is null with no city and no dungeon', () => {
    expect(currentLocation(EMPTY_ADVENTURE_STATE)).toBeNull()
  })
  it('is the current city outside adventures and during wilderness ones', () => {
    expect(currentLocation(withCities)).toEqual({ id: 'city:c2', kind: 'city', name: 'Vel' })
    expect(currentLocation({ ...withCities, current: adv('wilderness') })?.id).toBe('city:c2')
  })
  it('is the city of an urban adventure', () => {
    expect(currentLocation({ ...withCities, current: adv('urban', 'c1') })?.name).toBe('Ashport')
  })
  it('is the dungeon during a dungeon adventure', () => {
    expect(currentLocation({ ...withCities, current: adv('dungeon') })).toEqual({
      id: 'dungeon:a1',
      kind: 'dungeon',
      name: 'Dungeon',
    })
  })
  it('keys an expedition by its dungeon, so NPCs stay with the dungeon', () => {
    expect(currentLocation({ ...withCities, current: { ...adv('dungeon'), dungeonId: '3,-2' } })?.id).toBe('dungeon:3,-2')
  })
})

describe('window rect', () => {
  const vp = { width: 1200, height: 800 }
  it('keeps the title bar reachable', () => {
    expect(clampRect({ x: -5000, y: -50, width: 600, height: 400 }, vp)).toEqual({
      x: MIN_VISIBLE - 600,
      y: 0,
      width: 600,
      height: 400,
    })
    expect(clampRect({ x: 5000, y: 5000, width: 600, height: 400 }, vp)).toEqual({
      x: 1200 - MIN_VISIBLE,
      y: 800 - MIN_VISIBLE / 2,
      width: 600,
      height: 400,
    })
  })
  it('enforces min size and the viewport as max size', () => {
    const r = clampRect({ x: 0, y: 0, width: 10, height: 9000 }, vp)
    expect(r.width).toBe(MIN_WINDOW_WIDTH)
    expect(r.height).toBe(800)
  })
  it('defaults to a centred window below the tab bar', () => {
    expect(defaultRect(vp)).toEqual({ x: 100, y: 48, width: 1000, height: 736 })
  })
})
