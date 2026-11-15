import { describe, expect, it } from 'vitest'
import { seededRng } from './dice'
import { addFood, eatFood, foodDays, foodWeightLb } from './food'
import { hexKey, ORIGIN, type Hex } from './hex'
import { bestAttack, fish, forage, forageDc, hunt, hungerDamage } from './livingOffLand'
import { findTerrain } from './terrains'
import {
  daysCrossed,
  describeDay,
  enterCost,
  findRoute,
  foodLastsUntil,
  hexesPerDay,
  restOfDay,
  routeFood,
  seasonOf,
  type TravelOptions,
} from './travel'
import { FRESH_WORLD_CLOCK, type WorldHex, type WorldState } from './world'

/** A hand-made world: a row of hexes along i (j = 0), plus whatever `extra` adds. */
function strip(terrains: string[], extra: Record<string, WorldHex> = {}): WorldState {
  const hexes: Record<string, WorldHex> = {}
  terrains.forEach((t, i) => (hexes[hexKey({ i, j: 0 })] = { t }))
  return {
    seed: 1,
    size: { width: 100, height: 100 },
    cuts: { cold: 0, dry: 0, tropical: 1 },
    hexes: { ...hexes, ...extra },
    hero: ORIGIN,
    ...FRESH_WORLD_CLOCK,
    sellableSpells: [],
  }
}
const onFoot: TravelOptions = { landSpeed: 0, vessel: null }
const h = (i: number, j = 0): Hex => ({ i, j })

describe('speed and seasons', () => {
  it('hexes per day = 1 + speed % / 100, at least 0.25', () => {
    expect(hexesPerDay(0)).toBe(1)
    expect(hexesPerDay(100 - 33)).toBeCloseTo(1.67)
    expect(hexesPerDay(-33)).toBeCloseTo(0.67)
    expect(hexesPerDay(-200)).toBe(0.25)
  })

  it('seasons cycle wet → dry → cold, 20 days each', () => {
    expect(seasonOf(0)).toBe('wet')
    expect(seasonOf(19.9)).toBe('wet')
    expect(seasonOf(20)).toBe('dry')
    expect(seasonOf(45)).toBe('cold')
    expect(seasonOf(60)).toBe('wet')
    expect(describeDay(21.5)).toBe('Day 22 (Dry season, day 2)')
  })

  it('counts the days that start on the way and the rest of a day', () => {
    expect(daysCrossed(0, 2.4)).toBe(2)
    expect(daysCrossed(2.4, 0.8)).toBe(1)
    expect(daysCrossed(0.5, 0.4)).toBe(0)
    expect(restOfDay(2.25)).toBeCloseTo(0.75)
    expect(restOfDay(3)).toBe(1)
  })
})

describe('routes', () => {
  it('costs the entered hex terrain; water needs a fitting vessel', () => {
    const w = strip(['plains', 'mountains', 'sea', 'freshwater'])
    expect(enterCost(w, h(1), onFoot)).toBeCloseTo(1 / 0.67)
    expect(enterCost(w, h(1), { landSpeed: 100, vessel: null })).toBeCloseTo(1 / 1.67)
    expect(enterCost(w, h(2), onFoot)).toBeNull()
    const rowboat = { name: 'rowboat', speed: 33, seaGoing: false }
    expect(enterCost(w, h(2), { ...onFoot, vessel: rowboat })).toBeNull()
    expect(enterCost(w, h(3), { ...onFoot, vessel: rowboat })).toBeCloseTo(1 / 1.33)
    expect(enterCost(w, h(2), { ...onFoot, vessel: { name: 'passage', speed: 100, seaGoing: true } })).toBe(0.5)
    expect(enterCost(w, h(9), onFoot)).toBeNull()
  })

  it('finds the fewest-days path, over or around slow and impassable terrain', () => {
    const extra: Record<string, WorldHex> = {
      [hexKey(h(0, 1))]: { t: 'plains' },
      [hexKey(h(1, 1))]: { t: 'plains' },
    }
    // A mountain in the way: crossing it (1.49 + 1 days) beats the 3-day detour.
    const hill = strip(['plains', 'mountains', 'plains'], extra)
    const over = findRoute(hill, h(0), h(2), onFoot)!
    expect(over.path).toEqual([h(1), h(2)])
    expect(over.days).toBeCloseTo(1 / 0.67 + 1)
    // Sea in the way (no ship): around it, 3 days.
    const sea = strip(['plains', 'sea', 'plains'], extra)
    const around = findRoute(sea, h(0), h(2), onFoot)!
    expect(around.path).toEqual([h(0, 1), h(1, 1), h(2)])
    expect(around.days).toBe(3)
    expect(findRoute(sea, h(0), h(7), onFoot)).toBeNull()
  })

  it('works out the food a route needs (none for days starting in a town)', () => {
    const w = strip(['plains', 'plains', 'plains', 'plains'])
    const route = findRoute(w, h(0), h(3), onFoot)!
    expect(routeFood(w, 0, route, onFoot)).toBe(3)
    expect(routeFood(w, 0.5, findRoute(w, h(0), h(1), onFoot)!, onFoot)).toBe(1)
    expect(foodLastsUntil(w, 0, route, onFoot, 1)).toBe(0)
    expect(foodLastsUntil(w, 0, route, onFoot, 5)).toBe(2)
    const town = strip(['plains', 'plains'], {})
    town.hexes[hexKey(h(1))] = { t: 'plains', f: { type: 'settlement', sub: 'village', size: 'village', name: 'X', details: [] } }
    expect(routeFood(town, 0, findRoute(town, h(0), h(1), onFoot)!, onFoot)).toBe(0)
  })
})

describe('food', () => {
  it('adds, counts, weighs and eats food', () => {
    let owned = addFood([], 'food_ration', 3)
    owned = addFood(owned, 'food_ration', 2)
    expect(foodDays(owned)).toBe(5)
    expect(foodWeightLb(owned)).toBe(15)
    const r = eatFood(owned, 7)
    expect(r.eaten).toBe(5)
    expect(r.owned).toEqual([])
    expect(eatFood(owned, 2).owned).toEqual([{ key: 'food_ration', count: 3 }])
  })
})

describe('living off the land', () => {
  const plains = findTerrain('plains')!
  const sea = findTerrain('sea')!
  it('uses the terrain difficulty', () => {
    expect(forageDc(plains)).toBe(11)
    expect(forageDc(findTerrain('snowy_plains')!)).toBe(15)
    expect(forageDc(sea)).toBe(13)
  })

  it('forage, hunt and fish give 1, 3 and 2 food on success', () => {
    const big = [{ source: 'test', amount: 50 }]
    const tiny = [{ source: 'test', amount: -50 }]
    expect(forage(plains, big, seededRng(1))).toMatchObject({ success: true, food: 1 })
    expect(forage(plains, tiny, seededRng(1))).toMatchObject({ success: false, food: 0 })
    const bow = { name: 'Bow', rollKey: 'range_attack_roll', modifiers: big }
    expect(hunt(plains, big, bow, seededRng(2))).toMatchObject({ success: true, food: 3 })
    expect(hunt(plains, big, null, seededRng(2))).toMatchObject({ success: false })
    expect(hunt(plains, tiny, bow, seededRng(2)).log).toMatch(/no game/)
    const f = fish(sea, tiny, big, seededRng(3))
    expect(f).toMatchObject({ success: true, food: 2 })
    expect(f.log).toMatch(/animal handling/)
  })

  it('picks the best attack and rolls hunger through the damage table', () => {
    const a = { modifiers: [{ source: 'x', amount: 1 }] }
    const b = { modifiers: [{ source: 'x', amount: 3 }] }
    expect(bestAttack([a, b])).toBe(b)
    expect(bestAttack([])).toBeNull()
    const hd = hungerDamage(seededRng(4))
    expect([0, 1, 2]).toContain(hd.points)
  })
})
