import { describe, expect, it } from 'vitest'
import { HERO_MOVEMENT, bodyCells, cellAt, gap, waterShare, type Movement } from './battleMap'
import { allTerrains, findTerrain } from './terrains'
import {
  MAP_SIZES,
  MAP_SIZE_SQUARES,
  WATER_HEAVY_SHARE,
  generateMap,
  mapSizeForRoll,
  placeCombatants,
  rollStartingDistance,
} from './battleMapGen'

/** A small deterministic RNG (mulberry32). */
function seeded(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const face = (f: number, sides: number) => (f - 1) / sides + 0.001
const seq = (...values: number[]) => {
  let i = 0
  return () => values[i++ % values.length]
}

describe('starting distance and map size', () => {
  it('2d6 × 10\'; the smallest preset that fits: 2–5 small, 6–8 medium, 9–12 large', () => {
    expect(rollStartingDistance(seq(face(1, 6), face(4, 6)))).toMatchObject({ total: 5, feet: 50, squares: 10, size: 'small' })
    expect(rollStartingDistance(seq(face(3, 6), face(3, 6)))).toMatchObject({ feet: 60, size: 'medium' })
    expect(rollStartingDistance(seq(face(6, 6), face(6, 6)))).toMatchObject({ feet: 120, squares: 24, size: 'large' })
    expect([2, 5, 6, 8, 9, 12].map(mapSizeForRoll)).toEqual(['small', 'small', 'medium', 'medium', 'large', 'large'])
  })

  it('every preset holds its largest distance in a straight line (hero at column 1)', () => {
    const widest = { small: 10, medium: 16, large: 24 }
    for (const size of MAP_SIZES) expect(1 + widest[size]).toBeLessThan(MAP_SIZE_SQUARES[size] - 1)
  })
})

describe('generated maps', () => {
  it('each terrain type and size makes a square map of its preset size', () => {
    expect(allTerrains().length).toBeGreaterThanOrEqual(18)
    for (const t of allTerrains())
      for (const size of MAP_SIZES) {
        const m = generateMap(t.battleMap, size, seeded(7))
        expect(m.width).toBe(MAP_SIZE_SQUARES[size])
        expect(m.cells).toHaveLength(m.width * m.height)
      }
  })

  it('a water-heavy map is more than 70% water', () => {
    for (const t of allTerrains())
      for (const size of MAP_SIZES)
        expect(waterShare(generateMap(t.battleMap, size, seeded(3), { waterHeavy: true }))).toBeGreaterThan(WATER_HEAVY_SHARE)
    // Lakes and sea are water-heavy by themselves.
    expect(waterShare(generateMap(findTerrain('sea')!.battleMap, 'medium', seeded(5)))).toBeGreaterThan(WATER_HEAVY_SHARE)
  })
})

describe('placing the combatants', () => {
  const walk: Movement = HERO_MOVEMENT
  it('the nearest enemy stands at the rolled distance; the others no nearer', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const rng = seeded(seed)
      const map = generateMap(findTerrain('forest')!.battleMap, 'large', rng)
      const enemies = [
        { id: 'a', size: 'normal' as const, movement: walk },
        { id: 'b', size: 'large' as const, movement: walk },
        { id: 'c', size: 'normal' as const, movement: walk },
      ]
      const p = placeCombatants(map, 20, enemies, rng)
      const hero = { pos: p.hero, size: 'normal' as const }
      expect(cellAt(p.map, p.hero.x, p.hero.y)).toEqual({ terrain: 'floor', water: false })
      const da = gap(hero, { pos: p.enemies.a, size: 'normal' })
      expect(da).toBe(20)
      expect(gap(hero, { pos: p.enemies.b, size: 'large' })).toBeGreaterThanOrEqual(da)
      // Nobody overlaps.
      const squares = [
        ...bodyCells(hero),
        ...bodyCells({ pos: p.enemies.a, size: 'normal' }),
        ...bodyCells({ pos: p.enemies.b, size: 'large' }),
        ...bodyCells({ pos: p.enemies.c, size: 'normal' }),
      ].map((q) => `${q.x},${q.y}`)
      expect(new Set(squares).size).toBe(squares.length)
    }
  })

  it('swim-only enemies start in water; the hero on land', () => {
    const rng = seeded(11)
    const map = generateMap(findTerrain('dungeon')!.battleMap, 'medium', rng, { waterHeavy: true })
    const p = placeCombatants(map, 12, [{ id: 'shark', size: 'normal', movement: { mode: 'swim', feet: 60, swims: true } }], rng)
    expect(cellAt(p.map, p.enemies.shark.x, p.enemies.shark.y)?.water).toBe(true)
    expect(cellAt(p.map, p.hero.x, p.hero.y)?.water).toBe(false)
  })
})
