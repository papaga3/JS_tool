import { describe, expect, it } from 'vitest'
import { computeClimateCuts, zoneAt } from './climate'
import { seededRng } from './dice'
import {
  hexDistance,
  hexesWithin,
  hexKey,
  hexNeighbors,
  hexRing,
  hexToOffset,
  hexToPixel,
  inMap,
  offsetToHex,
  ORIGIN,
  pixelToHex,
} from './hex'
import { findTerrain, worldTerrains, ZONES } from './terrains'
import {
  convertToZone,
  createWorld,
  familyMember,
  generateTerrain,
  largestNearbyRegion,
  REVEAL_RADIUS,
  rollClimateTerrain,
  zoneOf,
  type WorldHex,
} from './world'

describe('hex maths', () => {
  it('rings, distances and neighbours', () => {
    expect(hexRing(ORIGIN, 0)).toEqual([ORIGIN])
    expect(hexRing(ORIGIN, 3)).toHaveLength(18)
    expect(hexRing(ORIGIN, 3).every((h) => hexDistance(h, ORIGIN) === 3)).toBe(true)
    expect(hexesWithin(ORIGIN, 15)).toHaveLength(1 + 3 * 15 * 16)
    expect(hexNeighbors({ i: 2, j: -1 }).every((n) => hexDistance(n, { i: 2, j: -1 }) === 1)).toBe(true)
  })

  it('offset and pixel conversions round-trip', () => {
    for (const h of hexesWithin({ i: 4, j: -7 }, 4)) {
      const { col, row } = hexToOffset(h)
      expect(offsetToHex(col, row)).toEqual(h)
      const p = hexToPixel(h, 10)
      expect(pixelToHex(p.x + 2, p.y - 3, 10)).toEqual(h)
    }
  })

  it('keeps hexes inside a rectangle centred on the origin', () => {
    const size = { width: 10, height: 6 }
    expect(inMap(ORIGIN, size)).toBe(true)
    expect(inMap(offsetToHex(-5, -3), size)).toBe(true)
    expect(inMap(offsetToHex(4, 2), size)).toBe(true)
    expect(inMap(offsetToHex(5, 0), size)).toBe(false)
    expect(inMap(offsetToHex(0, -4), size)).toBe(false)
  })
})

describe('climate zones', () => {
  it('splits the map 20 / 20 / 30 / 30, cold in the north', () => {
    const size = { width: 80, height: 80 }
    const seed = 1234
    const cuts = computeClimateCuts(size, seed)
    const counts = { cold: 0, dry: 0, tropical: 0, temperate: 0 }
    let northCold = 0
    let southCold = 0
    for (let row = -40; row < 40; row++)
      for (let col = -40; col < 40; col++) {
        const z = zoneAt(offsetToHex(col, row), size, seed, cuts)
        counts[z]++
        if (z === 'cold') {
          if (row < 0) northCold++
          else southCold++
        }
      }
    const n = 80 * 80
    expect(counts.cold / n).toBeCloseTo(0.2, 1)
    expect(counts.dry / n).toBeCloseTo(0.2, 1)
    expect(counts.tropical / n).toBeCloseTo(0.3, 1)
    expect(counts.temperate / n).toBeCloseTo(0.3, 1)
    expect(northCold).toBeGreaterThan(southCold * 4)
  })
})

describe('terrain data for the world map', () => {
  it('every zone has terrains and a plains member; monsters_as names a real terrain', () => {
    for (const zone of ZONES) {
      expect(worldTerrains().some((t) => (t.world!.weights[zone] ?? 0) > 0)).toBe(true)
      expect(familyMember('plains', zone)).not.toBeNull()
    }
    for (const t of worldTerrains()) if (t.world!.monstersAs) expect(findTerrain(t.world!.monstersAs)).toBeDefined()
    expect(findTerrain('desert')!.climate).toBe('dry')
    expect(findTerrain('city')!.world).toBeNull()
  })

  it('converts across zone borders by family (option B)', () => {
    expect(convertToZone('forest', 'cold')).toBe('snowy_forest')
    expect(convertToZone('forest', 'tropical')).toBe('jungle')
    expect(convertToZone('forest', 'dry')).toBe('scrub')
    expect(convertToZone('mountains', 'dry')).toBe('dry_mountains')
    expect(convertToZone('plains', 'tropical')).toBe('plains')
    expect(convertToZone('swamp', 'cold')).toBeNull()
    expect(convertToZone('desert', 'temperate')).toBeNull()
    expect(convertToZone('sea', 'cold')).toBe('sea')
  })

  it('rolls only terrains of the zone', () => {
    const rng = seededRng(5)
    for (let n = 0; n < 200; n++) {
      const key = rollClimateTerrain('cold', rng)
      expect(findTerrain(key)!.world!.weights.cold).toBeGreaterThan(0)
    }
  })
})

describe('world generation', () => {
  const size = { width: 60, height: 60 }

  it('creates the start town on its zone plains with the 15-hex radius generated', () => {
    const world = createWorld({ seed: 42, size, townName: 'Kau' }, seededRng(1))
    const start = world.hexes[hexKey(ORIGIN)]
    expect(start.f).toMatchObject({ type: 'settlement', size: 'metropolis', name: 'Kau' })
    expect(start.t).toBe(familyMember('plains', zoneOf(world, ORIGIN))!.key)
    const expected = hexesWithin(ORIGIN, REVEAL_RADIUS).filter((h) => inMap(h, size)).length
    expect(Object.keys(world.hexes)).toHaveLength(expected)
    for (const [, wh] of Object.entries(world.hexes)) expect(findTerrain(wh.t)?.world).toBeTruthy()
  })

  it('keeps generated hexes and only adds new ones', () => {
    const world = createWorld({ seed: 7, size }, seededRng(2))
    const far = { i: 20, j: 0 }
    const more = generateTerrain(world, far, 4, seededRng(3))
    for (const [k, v] of Object.entries(world.hexes)) expect(more.hexes[k]).toEqual(v)
    expect(more.hexes[hexKey(far)]).toBeDefined()
    expect(generateTerrain(more, far, 4, seededRng(4))).toBe(more)
  })

  it('every hex matches its zone (terrain belongs to it or is water)', () => {
    const world = createWorld({ seed: 99, size }, seededRng(8))
    for (const [k, wh] of Object.entries(world.hexes)) {
      const [i, j] = k.split(',').map(Number)
      const zone = zoneOf(world, { i, j })
      const w = findTerrain(wh.t)!.world!
      expect(w.family === 'water' || (w.weights[zone] ?? 0) > 0).toBe(true)
    }
  })

  it('finds the largest contiguous region nearby', () => {
    const hexes: Record<string, WorldHex> = {}
    for (const h of hexesWithin({ i: 2, j: 0 }, 1)) hexes[hexKey(h)] = { t: 'forest' }
    hexes[hexKey({ i: -2, j: 0 })] = { t: 'hills' }
    expect(largestNearbyRegion(hexes, ORIGIN, seededRng(1))).toBe('forest')
    expect(largestNearbyRegion({}, ORIGIN, seededRng(1))).toBeNull()
  })
})
