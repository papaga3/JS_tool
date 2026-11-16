import type { RollModifier } from './rolls'

/**
 * The battle map (user design, 2026-11-14; see DESIGN_NOTES "Battle map"). Pure rules: the grid, terrain,
 * movement (who may go where, at what cost), line of sight, cover, and attack reach / range.
 * - **5' squares; diagonals cost 5'.**
 * - Terrain: floor, wall (blocks movement and sight), difficult (double cost), partial cover (−2) and heavy
 *   cover (−4) to attacks on a target behind or in it. **Water** is a layer on any square: walkers pay double.
 * - **Fliers and burrowers ignore terrain** (they may pass through walls but not stop in one); walls still block
 *   sight. **Swim-only** creatures move only in water; swimmers cross water at normal cost.
 * - Creatures are **1×1 or 2×2 (large)**; a position is the top-left square.
 */

export const SQUARE_FEET = 5

export const TERRAINS = ['floor', 'wall', 'difficult', 'partial_cover', 'heavy_cover'] as const
export type Terrain = (typeof TERRAINS)[number]
export const isTerrain = (v: unknown): v is Terrain => (TERRAINS as readonly unknown[]).includes(v)

export const TERRAIN_INFO: Record<Terrain, { name: string; description: string }> = {
  floor: { name: 'Floor', description: 'Open ground.' },
  wall: { name: 'Wall', description: 'Blocks movement and line of sight.' },
  difficult: { name: 'Difficult', description: 'Rubble, mud, undergrowth: costs double to enter.' },
  partial_cover: { name: 'Partial cover', description: 'Crates, bushes: −2 to attacks on a target behind or in it. Costs double to enter.' },
  heavy_cover: { name: 'Heavy cover', description: 'Pillars, trees: −4 to attacks on a target behind or in it. Costs double to enter.' },
}

/** Attack penalty of a cover square (user: partial −2, heavy −4). */
export const coverPenalty = (t: Terrain): number => (t === 'partial_cover' ? 2 : t === 'heavy_cover' ? 4 : 0)

export type Cell = { terrain: Terrain; water: boolean }

export type BattleMap = {
  width: number
  height: number
  /** Row-major: index = y × width + x. */
  cells: Cell[]
  /** Optional art (dungeon rooms): floor / wall tiles and decor sprites, paths under public/assets/. */
  art?: MapArt
}

/** Pictures for a map: the terrain still decides the rules; this is only how it looks. */
export type MapArt = { floor?: string; wall?: string; decor: { x: number; y: number; sprite: string }[] }

export type Pos = { x: number; y: number }

export type CreatureSize = 'normal' | 'large'
export const CREATURE_SIZES: readonly CreatureSize[] = ['normal', 'large']
/** Squares per side: 1, or 2 for large creatures. */
export const footprint = (size: CreatureSize): number => (size === 'large' ? 2 : 1)

/** A creature on the map: its top-left square and its size. */
export type Body = { pos: Pos; size: CreatureSize }

export const emptyMap = (width: number, height: number): BattleMap => ({
  width,
  height,
  cells: Array.from({ length: width * height }, () => ({ terrain: 'floor' as Terrain, water: false })),
})

export const inBounds = (m: BattleMap, x: number, y: number): boolean => x >= 0 && y >= 0 && x < m.width && y < m.height
export const cellIndex = (m: BattleMap, x: number, y: number): number => y * m.width + x
export const cellAt = (m: BattleMap, x: number, y: number): Cell | undefined =>
  inBounds(m, x, y) ? m.cells[cellIndex(m, x, y)] : undefined

/** The squares a body covers. */
export function bodyCells(b: Body): Pos[] {
  const n = footprint(b.size)
  const out: Pos[] = []
  for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) out.push({ x: b.pos.x + dx, y: b.pos.y + dy })
  return out
}

/** "C7": column letter(s), row number (1-based), for the log. */
export function cellLabel(p: Pos): string {
  let n = p.x
  let col = ''
  do {
    col = String.fromCharCode(65 + (n % 26)) + col
    n = Math.floor(n / 26) - 1
  } while (n >= 0)
  return `${col}${p.y + 1}`
}

/** A changed copy of the map with one square set (used by the map editor). */
export function setCell(m: BattleMap, p: Pos, change: Partial<Cell>): BattleMap {
  if (!inBounds(m, p.x, p.y)) return m
  const i = cellIndex(m, p.x, p.y)
  const cells = m.cells.slice()
  cells[i] = { ...cells[i], ...change }
  return { ...m, cells }
}

/** Share of the map's squares under water (0–1). */
export const waterShare = (m: BattleMap): number => m.cells.filter((c) => c.water).length / m.cells.length

// ---------------------------------------------------------------- movement

export type MoveMode = 'walk' | 'fly' | 'burrow' | 'swim'

/**
 * How a creature moves. `walk`: terrain costs apply (water double unless it swims). `fly` / `burrow`: ignores
 * terrain. `swim`: swim-only, water squares only.
 */
export type Movement = { mode: MoveMode; feet: number; swims: boolean }

export const HERO_MOVEMENT: Movement = { mode: 'walk', feet: 30, swims: false }
/** When a movement text can't be read (Claude's default): a 30' walker. */
export const DEFAULT_MOVEMENT: Movement = HERO_MOVEMENT

/**
 * Reads a monster's movement text: `"40'"`, `"20' (10')"` (turning distance, ignored), `"30' Fly 60'"`,
 * `"Swim 30'"`, `"20' (15') Burrow 20' (15')"`, `"30' Unarmored 40'"` (the first speed counts). Fliers and
 * burrowers use their fastest speed and ignore terrain; a creature with only a swim speed is swim-only.
 */
export function parseMovement(text: string): Movement {
  const clean = text.replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' ')
  const speeds: Record<'walk' | 'fly' | 'swim' | 'burrow', number> = { walk: 0, fly: 0, swim: 0, burrow: 0 }
  let walkSet = false
  const re = /([A-Za-z][A-Za-z ]*?)?\s*(\d+)\s*'?/g
  for (let m = re.exec(clean); m; m = re.exec(clean)) {
    const word = (m[1] ?? '').trim().toLowerCase()
    const feet = Number(m[2])
    if (word === '' && !walkSet) {
      speeds.walk = feet
      walkSet = true
    } else if (word.endsWith('fly')) speeds.fly = Math.max(speeds.fly, feet)
    else if (word.endsWith('swim')) speeds.swim = Math.max(speeds.swim, feet)
    else if (word.endsWith('burrow')) speeds.burrow = Math.max(speeds.burrow, feet)
    // Other words ("Unarmored", "Human Form", "Web"): alternative speeds, not used.
  }
  const any = walkSet || speeds.fly || speeds.swim || speeds.burrow
  if (!any) return DEFAULT_MOVEMENT
  const swims = speeds.swim > 0
  if (speeds.fly || speeds.burrow)
    return {
      mode: speeds.fly ? 'fly' : 'burrow',
      feet: Math.max(speeds.walk, speeds.fly, speeds.burrow),
      swims,
    }
  if (!walkSet && swims) return { mode: 'swim', feet: speeds.swim, swims }
  return { mode: 'walk', feet: speeds.walk, swims }
}

export const describeMovement = (mv: Movement): string =>
  mv.mode === 'walk'
    ? `${mv.feet}'${mv.swims ? ', swims' : ''}`
    : mv.mode === 'swim'
      ? `swim ${mv.feet}' (water only)`
      : `${mv.mode} ${mv.feet}' (ignores terrain)`

export const ignoresTerrain = (mv: Movement): boolean => mv.mode === 'fly' || mv.mode === 'burrow'

/** Cost (in squares) to enter one square, or null when it can't. */
export function squareCost(m: BattleMap, x: number, y: number, mv: Movement): number | null {
  const c = cellAt(m, x, y)
  if (!c) return null
  if (ignoresTerrain(mv)) return 1
  if (mv.mode === 'swim') return c.water && c.terrain !== 'wall' ? 1 : null
  if (c.terrain === 'wall') return null
  const rough = c.terrain !== 'floor' || (c.water && !mv.swims)
  return rough ? 2 : 1
}

/** Whether a creature may end its move on this square. */
export function canStopOn(m: BattleMap, x: number, y: number, mv: Movement): boolean {
  const c = cellAt(m, x, y)
  if (!c || c.terrain === 'wall') return false
  return mv.mode !== 'swim' || c.water
}

/** Cost to move a body's top-left to `p` (the costliest of its squares), or null. */
function bodyCost(m: BattleMap, p: Pos, size: CreatureSize, mv: Movement): number | null {
  let worst = 0
  for (const c of bodyCells({ pos: p, size })) {
    const cost = squareCost(m, c.x, c.y, mv)
    if (cost === null) return null
    worst = Math.max(worst, cost)
  }
  return worst
}

export const canBodyStop = (m: BattleMap, p: Pos, size: CreatureSize, mv: Movement): boolean =>
  bodyCells({ pos: p, size }).every((c) => canStopOn(m, c.x, c.y, mv))

export type Mover = { size: CreatureSize; movement: Movement }

/**
 * What else is on the map, as square indexes: `blocked` squares (enemies of the mover) can't be crossed;
 * `occupied` squares (anyone else) can be crossed but not stopped on.
 */
export type Occupancy = { blocked: ReadonlySet<number>; occupied: ReadonlySet<number> }

const STEPS: readonly Pos[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
  { x: 1, y: 1 },
  { x: 1, y: -1 },
  { x: -1, y: 1 },
  { x: -1, y: -1 },
]

export type MoveCosts = {
  /** Cost in squares to bring the top-left to each square index (-1: unreachable). */
  cost: Int32Array
  /** The previous square index on the cheapest path (-1 at the start). */
  prev: Int32Array
}

/**
 * Cheapest move costs from `from` (Dijkstra; costs are 1 or 2 per step, diagonals included). A walker can't cut
 * a corner between two walls. Squares beyond `limit` are left unreachable.
 */
export function moveCosts(m: BattleMap, mover: Mover, from: Pos, occ: Occupancy, limit = Infinity): MoveCosts {
  const n = m.width * m.height
  const cost = new Int32Array(n).fill(-1)
  const prev = new Int32Array(n).fill(-1)
  const side = footprint(mover.size)
  const hits = (p: Pos, set: ReadonlySet<number>) =>
    bodyCells({ pos: p, size: mover.size }).some((c) => set.has(cellIndex(m, c.x, c.y)))
  const start = cellIndex(m, from.x, from.y)
  cost[start] = 0
  // A bucket queue: costs are small integers.
  const buckets: number[][] = [[start]]
  for (let d = 0; d < buckets.length; d++) {
    const bucket = buckets[d]
    if (!bucket) continue
    for (let i = 0; i < bucket.length; i++) {
      const at = bucket[i]
      if (cost[at] !== d) continue
      const x = at % m.width
      const y = Math.floor(at / m.width)
      for (const s of STEPS) {
        const p = { x: x + s.x, y: y + s.y }
        if (p.x < 0 || p.y < 0 || p.x + side > m.width || p.y + side > m.height) continue
        if (s.x && s.y && side === 1 && !ignoresTerrain(mover.movement)) {
          const a = cellAt(m, x + s.x, y)
          const b = cellAt(m, x, y + s.y)
          if (a?.terrain === 'wall' && b?.terrain === 'wall') continue
        }
        const step = bodyCost(m, p, mover.size, mover.movement)
        if (step === null || hits(p, occ.blocked)) continue
        const total = d + step
        if (total > limit) continue
        const idx = cellIndex(m, p.x, p.y)
        if (cost[idx] !== -1 && cost[idx] <= total) continue
        cost[idx] = total
        prev[idx] = at
        ;(buckets[total] ??= []).push(idx)
      }
    }
  }
  return { cost, prev }
}

/** Where a mover may end its move within `budget` squares: index → cost. */
export function reachable(
  m: BattleMap,
  mover: Mover,
  from: Pos,
  occ: Occupancy,
  budget: number,
): Map<number, number> {
  const { cost } = moveCosts(m, mover, from, occ, budget)
  const out = new Map<number, number>()
  cost.forEach((c, i) => {
    if (c < 0) return
    const p = { x: i % m.width, y: Math.floor(i / m.width) }
    const cells = bodyCells({ pos: p, size: mover.size })
    if (c > 0 && cells.some((q) => occ.occupied.has(cellIndex(m, q.x, q.y)))) return
    if (!canBodyStop(m, p, mover.size, mover.movement)) return
    out.set(i, c)
  })
  return out
}

/** The squares (top-left indexes) of the cheapest path to `to`, start excluded; empty if unreachable. */
export function pathTo(m: BattleMap, costs: MoveCosts, to: Pos): number[] {
  let at = cellIndex(m, to.x, to.y)
  if (costs.cost[at] < 0) return []
  const path: number[] = []
  while (costs.prev[at] !== -1) {
    path.push(at)
    at = costs.prev[at]
  }
  return path.reverse()
}

export const posOf = (m: BattleMap, index: number): Pos => ({ x: index % m.width, y: Math.floor(index / m.width) })

/** The squares other creatures stand on, for `occupancy`. */
export function squaresOf(m: BattleMap, bodies: readonly Body[]): Set<number> {
  const out = new Set<number>()
  for (const b of bodies) for (const c of bodyCells(b)) if (inBounds(m, c.x, c.y)) out.add(cellIndex(m, c.x, c.y))
  return out
}

// ---------------------------------------------------------------- distance, sight, cover

/** Squares between two bodies (Chebyshev, footprint to footprint): 1 = adjacent (diagonals count). */
export function gap(a: Body, b: Body): number {
  const an = footprint(a.size)
  const bn = footprint(b.size)
  const dx = Math.max(0, b.pos.x - (a.pos.x + an - 1), a.pos.x - (b.pos.x + bn - 1))
  const dy = Math.max(0, b.pos.y - (a.pos.y + an - 1), a.pos.y - (b.pos.y + bn - 1))
  return Math.max(dx, dy)
}

export const distanceFeet = (a: Body, b: Body): number => gap(a, b) * SQUARE_FEET

/** The squares a straight line from one square's centre to another's crosses (both ends excluded). */
export function lineSquares(a: Pos, b: Pos): Pos[] {
  const steps = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) * 4
  const out: Pos[] = []
  const seen = new Set<string>()
  for (let i = 1; i < steps; i++) {
    const t = i / steps
    const p = { x: Math.floor(a.x + 0.5 + (b.x - a.x) * t), y: Math.floor(a.y + 0.5 + (b.y - a.y) * t) }
    const k = `${p.x},${p.y}`
    if ((p.x === a.x && p.y === a.y) || (p.x === b.x && p.y === b.y) || seen.has(k)) continue
    seen.add(k)
    out.push(p)
  }
  return out
}

export type Sight = { visible: boolean; /** Cover penalty (0, 2 or 4) along the best line, the target's square included. */ cover: number }

/**
 * Line of sight from one body to another: some line between a square of each, not crossing a wall. Cover: the
 * worst cover square on that line or under the target (the best line is used). Fliers don't see through walls.
 */
export function sight(m: BattleMap, from: Body, to: Body): Sight {
  const own = new Set([...bodyCells(from), ...bodyCells(to)].map((p) => `${p.x},${p.y}`))
  let best: Sight = { visible: false, cover: 0 }
  for (const a of bodyCells(from)) {
    for (const b of bodyCells(to)) {
      let blocked = false
      let cover = coverPenalty(cellAt(m, b.x, b.y)?.terrain ?? 'floor')
      for (const p of lineSquares(a, b)) {
        if (own.has(`${p.x},${p.y}`)) continue
        const t = cellAt(m, p.x, p.y)?.terrain ?? 'floor'
        if (t === 'wall') {
          blocked = true
          break
        }
        cover = Math.max(cover, coverPenalty(t))
      }
      if (blocked) continue
      if (!best.visible || cover < best.cover) best = { visible: true, cover }
      if (best.cover === 0) return best
    }
  }
  return best
}

// ---------------------------------------------------------------- attacks

/** An attack's reach: melee (adjacent) or ranged / thrown up to `rangeFt`. */
export type Reach = { kind: 'melee' } | { kind: 'ranged'; rangeFt: number }

export const reachOf = (rangeFt: number): Reach => (rangeFt > 0 ? { kind: 'ranged', rangeFt } : { kind: 'melee' })

export type AttackCheck = { ok: true; modifiers: RollModifier[] } | { ok: false; reason: string }

/** Penalty (user) for attacking beyond half the weapon's range. */
export const LONG_RANGE_PENALTY = 2
/** BFRPG: shooting at a foe while engaged (an enemy adjacent). */
export const ENGAGED_SHOT_PENALTY = 5

/**
 * Whether an attack can be made, and its situational modifiers (user rules): **melee only against an adjacent
 * foe**; **missile / thrown up to max range with line of sight: beyond half range −2**, −5 when the shooter is
 * engaged; cover under or in front of the target −2 / −4.
 */
export function checkAttack(m: BattleMap, attacker: Body, target: Body, reach: Reach, engaged: boolean): AttackCheck {
  const d = gap(attacker, target)
  const s = sight(m, attacker, target)
  const modifiers: RollModifier[] = []
  if (reach.kind === 'melee') {
    if (d > 1) return { ok: false, reason: `Not adjacent (${d * SQUARE_FEET}' away).` }
  } else {
    const feet = d * SQUARE_FEET
    if (feet > reach.rangeFt) return { ok: false, reason: `Out of range (${feet}' away, range ${reach.rangeFt}').` }
    if (!s.visible) return { ok: false, reason: 'No line of sight.' }
    if (feet > reach.rangeFt / 2) modifiers.push({ source: 'long range', amount: -LONG_RANGE_PENALTY })
    if (engaged) modifiers.push({ source: 'shooting while engaged', amount: -ENGAGED_SHOT_PENALTY })
  }
  if (s.visible && s.cover) modifiers.push({ source: s.cover >= 4 ? 'heavy cover' : 'partial cover', amount: -s.cover })
  return { ok: true, modifiers }
}

/** Whether `body` is engaged: some enemy body is adjacent. */
export const isEngaged = (body: Body, foes: readonly Body[]): boolean => foes.some((f) => gap(body, f) <= 1)

// ---------------------------------------------------------------- size changes

/**
 * Growing to 2×2 (DM's call, user rule): the first free 2×2 block that includes the creature's square (its
 * square as top-left first), or null if walls or others are in the way.
 */
export function growPosition(m: BattleMap, pos: Pos, mv: Movement, occupied: ReadonlySet<number>): Pos | null {
  const candidates = [pos, { x: pos.x - 1, y: pos.y }, { x: pos.x, y: pos.y - 1 }, { x: pos.x - 1, y: pos.y - 1 }]
  for (const p of candidates) {
    const cells = bodyCells({ pos: p, size: 'large' })
    if (!cells.every((c) => inBounds(m, c.x, c.y))) continue
    if (!canBodyStop(m, p, 'large', mv)) continue
    if (cells.some((c) => occupied.has(cellIndex(m, c.x, c.y)))) continue
    return p
  }
  return null
}
