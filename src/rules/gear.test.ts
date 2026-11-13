import { describe, expect, it } from 'vitest'
import { findGear, gearCapacityBonusLb, gearWeightLb, resolveGear, travelSpeed } from './gear'

const container = (extra: object) =>
  resolveGear({ key: 'c', name: 'c', type: 'container', cost: 100, ...extra })

describe('container type', () => {
  it('weighs 0.05 × hold and adds 0.5 × hold capacity', () => {
    expect(container({ hold: 40 })).toMatchObject({ weight: 2, capacityBonus: 20, typeName: 'Container' })
    expect(container({ hold: 5 })).toMatchObject({ weight: 0.25, capacityBonus: 2.5 })
  })
  it('an authored weight overrides the derived one', () => {
    expect(container({ hold: 40, weight: 3 })?.weight).toBe(3)
  })
  it('requires a positive hold', () => {
    expect(() => container({})).toThrow(/hold/)
    expect(() => container({ hold: 0 })).toThrow(/hold/)
  })
})

describe('resolveGear', () => {
  it('returns null for an unknown type (the catalog skips it with a warning)', () => {
    expect(resolveGear({ key: 'x', name: 'x', type: 'teleporter', cost: 1 })).toBeNull()
  })
  it('rejects a negative cost', () => {
    expect(() => container({ hold: 10, cost: -1 })).toThrow(/cost/)
  })
})

describe('owned gear', () => {
  it('loads the containers from items/gear_and_commodity', () => {
    expect(findGear('backpack')).toMatchObject({ type: 'container', hold: 40, weight: 2, capacityBonus: 20 })
  })
  it('sums weight and capacity bonus; containers stack', () => {
    const owned = [
      { id: '1', key: 'backpack' },
      { id: '2', key: 'backpack' },
      { id: '3', key: 'small_sack' },
    ]
    expect(gearWeightLb(owned)).toBe(5)
    expect(gearCapacityBonusLb(owned)).toBe(50)
    expect(gearWeightLb([{ id: 'x', key: 'gone' }])).toBe(0)
  })
})

describe('mount type', () => {
  const mount = (extra: object) =>
    resolveGear({ key: 'm', name: 'm', type: 'mount', cost: 100, ...extra })

  it('adds capacity and travel speed, and weighs nothing by default', () => {
    expect(mount({ capacity: 40, speed: 100 })).toMatchObject({
      capacityBonus: 40,
      speed: 100,
      bonusSpeed: 0,
      weight: 0,
      hold: 0,
      typeName: 'Mount',
    })
  })
  it('requires capacity and speed', () => {
    expect(() => mount({ speed: 100 })).toThrow(/capacity/)
    expect(() => mount({ capacity: 40 })).toThrow(/speed/)
    expect(() => mount({ capacity: 40, speed: -5 })).toThrow(/speed/)
  })
  it('loads the mounts from items/gear_and_commodity', () => {
    expect(findGear('riding_horse')).toMatchObject({ capacityBonus: 40, speed: 100, cost: 7500 })
    expect(findGear('ox_wagon')).toMatchObject({ capacityBonus: 260, speed: 30, cost: 5000 })
  })
  it('capacity stacks; speed is the slowest mount (you escort your wagon)', () => {
    const owned = [
      { id: '1', key: 'ox' },
      { id: '2', key: 'ox_wagon' },
      { id: '3', key: 'draft_horse' },
    ]
    expect(gearCapacityBonusLb(owned)).toBe(120 + 260 + 100)
    expect(travelSpeed(owned).base).toBe(20)
    expect(travelSpeed([{ id: '1', key: 'riding_horse' }, { id: '2', key: 'ox_wagon' }]).base).toBe(30)
    // Non-mounts don't drag the pace down.
    expect(travelSpeed([{ id: '1', key: 'riding_horse' }, { id: '2', key: 'backpack' }]).base).toBe(100)
    expect(travelSpeed([{ id: '1', key: 'backpack' }]).base).toBe(0)
  })
})

describe('navigation type and travel speed', () => {
  const nav = (extra: object) =>
    resolveGear({ key: 'n', name: 'n', type: 'navigation', cost: 100, ...extra })

  it('gives bonus speed, no base speed, and weighs 0 unless set', () => {
    expect(nav({ bonus_speed: 30 })).toMatchObject({ bonusSpeed: 30, speed: null, weight: 0 })
    expect(nav({ bonus_speed: 30, weight: 1 })?.weight).toBe(1)
    expect(() => nav({})).toThrow(/bonus_speed/)
  })
  it('loads the compass and map', () => {
    expect(findGear('compass')).toMatchObject({ bonusSpeed: 30, weight: 1, cost: 10000 })
    expect(findGear('map')).toMatchObject({ bonusSpeed: 10, weight: 0, cost: 1000 })
  })
  it('total = slowest mount speed + stacking bonuses (like AC)', () => {
    expect(
      travelSpeed([
        { id: '1', key: 'riding_horse' },
        { id: '2', key: 'ox_wagon' },
        { id: '3', key: 'compass' },
        { id: '4', key: 'map' },
        { id: '5', key: 'map' },
      ]),
    ).toEqual({ base: 30, bonus: 50, total: 80 })
    // Bonus applies even on foot (base 0).
    expect(travelSpeed([{ id: '1', key: 'map' }])).toEqual({ base: 0, bonus: 10, total: 10 })
    expect(travelSpeed([])).toEqual({ base: 0, bonus: 0, total: 0 })
  })
})
