import { describe, expect, it } from 'vitest'
import {
  HERO_MOVEMENT,
  cellIndex,
  cellLabel,
  checkAttack,
  emptyMap,
  gap,
  growPosition,
  lineSquares,
  moveCosts,
  parseMovement,
  reachable,
  setCell,
  sight,
  type BattleMap,
  type Cell,
  type Movement,
  type Pos,
} from './battleMap'

/** A map from rows of characters: . floor, # wall, d difficult, p partial cover, h heavy cover, ~ water. */
function draw(rows: string[]): BattleMap {
  let m = emptyMap(rows[0].length, rows.length)
  const kinds: Record<string, Partial<Cell>> = {
    '#': { terrain: 'wall' },
    d: { terrain: 'difficult' },
    p: { terrain: 'partial_cover' },
    h: { terrain: 'heavy_cover' },
    '~': { water: true },
  }
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (kinds[ch]) m = setCell(m, { x, y }, kinds[ch])
    }),
  )
  return m
}
const none = { blocked: new Set<number>(), occupied: new Set<number>() }
const walker = { size: 'normal' as const, movement: HERO_MOVEMENT }
const costTo = (m: BattleMap, mv: Movement, from: Pos, to: Pos, size: 'normal' | 'large' = 'normal') =>
  moveCosts(m, { size, movement: mv }, from, none).cost[cellIndex(m, to.x, to.y)]

describe('movement text', () => {
  it('reads walk, fly, swim and burrow speeds', () => {
    expect(parseMovement("40'")).toEqual({ mode: 'walk', feet: 40, swims: false })
    expect(parseMovement("20' (10')")).toEqual({ mode: 'walk', feet: 20, swims: false })
    expect(parseMovement("30' Fly 60' (10')")).toEqual({ mode: 'fly', feet: 60, swims: false })
    expect(parseMovement("40' Fly 30'")).toEqual({ mode: 'fly', feet: 40, swims: false })
    expect(parseMovement("20' (15') Burrow 20' (15')")).toEqual({ mode: 'burrow', feet: 20, swims: false })
    expect(parseMovement("Swim 30'")).toEqual({ mode: 'swim', feet: 30, swims: true })
    expect(parseMovement("30' Swim 40'")).toEqual({ mode: 'walk', feet: 30, swims: true })
    expect(parseMovement("30' Unarmored 40'")).toEqual({ mode: 'walk', feet: 30, swims: false })
    expect(parseMovement("10' fly 90'")).toMatchObject({ mode: 'fly', feet: 90 })
    expect(parseMovement('0')).toEqual({ mode: 'walk', feet: 0, swims: false })
    expect(parseMovement('???')).toEqual(HERO_MOVEMENT)
  })
})

describe('moving on the grid', () => {
  it('diagonals cost 5\' like straight steps; difficult terrain and water cost double for walkers', () => {
    const m = draw(['....', '....', '....', '....'])
    expect(costTo(m, HERO_MOVEMENT, { x: 0, y: 0 }, { x: 3, y: 3 })).toBe(3)
    const rough = draw(['.d~.'])
    expect(costTo(rough, HERO_MOVEMENT, { x: 0, y: 0 }, { x: 1, y: 0 })).toBe(2)
    expect(costTo(rough, HERO_MOVEMENT, { x: 0, y: 0 }, { x: 3, y: 0 })).toBe(5)
    expect(costTo(rough, { mode: 'walk', feet: 30, swims: true }, { x: 0, y: 0 }, { x: 3, y: 0 })).toBe(4)
  })

  it('walls block walkers; fliers and burrowers cross them but cannot stop in one', () => {
    const m = draw(['.#.', '.#.', '.#.'])
    expect(costTo(m, HERO_MOVEMENT, { x: 0, y: 1 }, { x: 2, y: 1 })).toBe(-1)
    const fly: Movement = { mode: 'fly', feet: 30, swims: false }
    expect(costTo(m, fly, { x: 0, y: 1 }, { x: 2, y: 1 })).toBe(2)
    const stops = reachable(m, { size: 'normal', movement: fly }, { x: 0, y: 1 }, none, 6)
    expect(stops.has(cellIndex(m, 1, 1))).toBe(false)
    expect(stops.has(cellIndex(m, 2, 1))).toBe(true)
  })

  it('a walker cannot cut a corner between two walls', () => {
    const m = draw(['.#', '#.'])
    expect(costTo(m, HERO_MOVEMENT, { x: 0, y: 0 }, { x: 1, y: 1 })).toBe(-1)
  })

  it('swim-only creatures move only in water', () => {
    const m = draw(['~~.~'])
    const swim: Movement = { mode: 'swim', feet: 30, swims: true }
    expect(costTo(m, swim, { x: 0, y: 0 }, { x: 1, y: 0 })).toBe(1)
    expect(costTo(m, swim, { x: 0, y: 0 }, { x: 3, y: 0 })).toBe(-1)
  })

  it('enemies block the way; allies can be crossed but not stopped on', () => {
    const m = draw(['...'])
    const mid = new Set([cellIndex(m, 1, 0)])
    expect(moveCosts(m, walker, { x: 0, y: 0 }, { blocked: mid, occupied: mid }).cost[2]).toBe(-1)
    const stops = reachable(m, walker, { x: 0, y: 0 }, { blocked: new Set(), occupied: mid }, 6)
    expect(stops.has(1)).toBe(false)
    expect(stops.get(2)).toBe(2)
  })

  it('a large creature needs room for its 2×2 block', () => {
    const m = draw(['....', '..#.', '....'])
    const big = { size: 'large' as const, movement: HERO_MOVEMENT }
    const stops = reachable(m, big, { x: 0, y: 0 }, none, 6)
    expect(stops.has(cellIndex(m, 1, 0))).toBe(false) // covers the wall at (2,1)
    expect(stops.has(cellIndex(m, 0, 1))).toBe(true)
  })

  it('stops within the budget only', () => {
    const m = draw(['........'])
    const stops = reachable(m, walker, { x: 0, y: 0 }, none, 6)
    expect(stops.has(6)).toBe(true)
    expect(stops.has(7)).toBe(false)
  })
})

describe('distance, sight and cover', () => {
  it('distance is counted footprint to footprint, diagonals included', () => {
    expect(gap({ pos: { x: 0, y: 0 }, size: 'normal' }, { pos: { x: 1, y: 1 }, size: 'normal' })).toBe(1)
    expect(gap({ pos: { x: 0, y: 0 }, size: 'normal' }, { pos: { x: 4, y: 2 }, size: 'normal' })).toBe(4)
    expect(gap({ pos: { x: 0, y: 0 }, size: 'normal' }, { pos: { x: 2, y: 0 }, size: 'large' })).toBe(2)
    expect(gap({ pos: { x: 4, y: 0 }, size: 'normal' }, { pos: { x: 2, y: 0 }, size: 'large' })).toBe(1)
  })

  it('a wall between blocks sight; cover between gives its penalty (the best line counts)', () => {
    const m = draw(['.....', '..#..', '.....'])
    const a = { pos: { x: 0, y: 1 }, size: 'normal' as const }
    const b = { pos: { x: 4, y: 1 }, size: 'normal' as const }
    expect(sight(m, a, b).visible).toBe(false)
    expect(sight(m, { pos: { x: 0, y: 0 }, size: 'normal' }, { pos: { x: 4, y: 0 }, size: 'normal' }).visible).toBe(true)
    // A large target is seen if any of its squares is.
    expect(sight(m, a, { pos: { x: 3, y: 1 }, size: 'large' }).visible).toBe(true)
    const c = draw(['..h..'])
    expect(sight(c, { pos: { x: 0, y: 0 }, size: 'normal' }, { pos: { x: 4, y: 0 }, size: 'normal' })).toEqual({
      visible: true,
      cover: 4,
    })
    expect(lineSquares({ x: 0, y: 0 }, { x: 2, y: 0 })).toEqual([{ x: 1, y: 0 }])
  })

  it('melee needs an adjacent foe; missiles need range and sight, −2 beyond half range, −5 when engaged', () => {
    const m = draw(['............'])
    const a = { pos: { x: 0, y: 0 }, size: 'normal' as const }
    const at = (x: number) => ({ pos: { x, y: 0 }, size: 'normal' as const })
    expect(checkAttack(m, a, at(1), { kind: 'melee' }, false)).toEqual({ ok: true, modifiers: [] })
    expect(checkAttack(m, a, at(2), { kind: 'melee' }, false)).toMatchObject({ ok: false })
    expect(checkAttack(m, a, at(5), { kind: 'ranged', rangeFt: 50 }, false)).toEqual({ ok: true, modifiers: [] })
    expect(checkAttack(m, a, at(6), { kind: 'ranged', rangeFt: 50 }, false)).toEqual({
      ok: true,
      modifiers: [{ source: 'long range', amount: -2 }],
    })
    expect(checkAttack(m, a, at(11), { kind: 'ranged', rangeFt: 50 }, false)).toMatchObject({ ok: false })
    expect(checkAttack(m, a, at(1), { kind: 'ranged', rangeFt: 50 }, true)).toEqual({
      ok: true,
      modifiers: [{ source: 'shooting while engaged', amount: -5 }],
    })
    const walled = draw(['..#...'])
    expect(checkAttack(walled, a, at(4), { kind: 'ranged', rangeFt: 50 }, false)).toEqual({
      ok: false,
      reason: 'No line of sight.',
    })
  })

  it('a target standing in cover gets its penalty, in melee too', () => {
    const m = draw(['.p'])
    expect(checkAttack(m, { pos: { x: 0, y: 0 }, size: 'normal' }, { pos: { x: 1, y: 0 }, size: 'normal' }, { kind: 'melee' }, false)).toEqual({
      ok: true,
      modifiers: [{ source: 'partial cover', amount: -2 }],
    })
  })
})

describe('size changes', () => {
  it('growing takes the first free 2×2 block that includes the square; none → null', () => {
    const m = draw(['....', '....', '....'])
    expect(growPosition(m, { x: 1, y: 1 }, HERO_MOVEMENT, new Set())).toEqual({ x: 1, y: 1 })
    expect(growPosition(m, { x: 3, y: 2 }, HERO_MOVEMENT, new Set())).toEqual({ x: 2, y: 1 })
    const tight = draw(['.#.', '#.#', '.#.'])
    expect(growPosition(tight, { x: 1, y: 1 }, HERO_MOVEMENT, new Set())).toBeNull()
  })
})

describe('labels', () => {
  it('names squares by column letter and row number', () => {
    expect(cellLabel({ x: 0, y: 0 })).toBe('A1')
    expect(cellLabel({ x: 27, y: 9 })).toBe('AB10')
  })
})
