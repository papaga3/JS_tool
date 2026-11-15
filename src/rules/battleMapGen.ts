import { defaultRng, rollDie, type Rng } from './dice'
import {
  SQUARE_FEET,
  bodyCells,
  canBodyStop,
  cellAt,
  cellIndex,
  emptyMap,
  footprint,
  gap,
  inBounds,
  setCell,
  type BattleMap,
  type Body,
  type Cell,
  type CreatureSize,
  type Movement,
  type Pos,
  type Terrain,
} from './battleMap'
import { MAP_FEATURES, type BattleMapRecipe, type MapFeature, type MapLayout } from './terrains'

/**
 * Battle map generation (user design, 2026-11-14; see DESIGN_NOTES "Battle map").
 * - **Starting distance: 2d6 × 10'** between the hero and the nearest enemy.
 * - **The smallest preset that fits it:** 2d6 2–5 → small 14×14, 6–8 → medium 20×20, 9–12 → large 30×30
 *   (about 28 / 44 / 28%).
 * - The map follows a **terrain type's recipe** (terrain/*.json: layout, features per 100 squares, water).
 *   **A swim-only enemy, or a water terrain → more than 70% water**; the hero (and walkers, when they can)
 *   start on land.
 */

export const MAP_SIZES = ['small', 'medium', 'large'] as const
export type MapSize = (typeof MAP_SIZES)[number]
export const isMapSize = (v: unknown): v is MapSize => (MAP_SIZES as readonly unknown[]).includes(v)
/** Squares per side (user chose "resize the presets" so each holds its distances). */
export const MAP_SIZE_SQUARES: Record<MapSize, number> = { small: 14, medium: 20, large: 30 }

/** The smallest preset for a 2d6 starting-distance roll: 2–5 small, 6–8 medium, 9–12 large. */
export const mapSizeForRoll = (total: number): MapSize => (total <= 5 ? 'small' : total <= 8 ? 'medium' : 'large')

/** Share of the map under water when a swim-only creature fights (user: more than 70%). */
export const WATER_HEAVY_SHARE = 0.7

export type DistanceRoll = { dice: [number, number]; total: number; feet: number; squares: number; size: MapSize; log: string }

/** Rolls the starting distance: 2d6 × 10' (the map size follows from it). */
export function rollStartingDistance(rng: Rng = defaultRng): DistanceRoll {
  const a = rollDie(6, rng)
  const b = rollDie(6, rng)
  const total = a + b
  const feet = total * 10
  const size = mapSizeForRoll(total)
  const n = MAP_SIZE_SQUARES[size]
  return {
    dice: [a, b],
    total,
    feet,
    squares: feet / SQUARE_FEET,
    size,
    log: `Starting distance 2d6 (${a}+${b}) × 10' = ${feet}': ${size} map (${n}×${n}).`,
  }
}

/** A set starting distance (wilderness encounters: after the approach phase, ≤ 120'), rounded to 10'. */
export function distanceForFeet(feet: number): DistanceRoll {
  const total = Math.min(12, Math.max(1, Math.round(feet / 10)))
  const size = mapSizeForRoll(total)
  const n = MAP_SIZE_SQUARES[size]
  const f = total * 10
  return { dice: [0, 0], total, feet: f, squares: f / SQUARE_FEET, size, log: `Starting distance ${f}': ${size} map (${n}×${n}).` }
}

const randInt = (rng: Rng, n: number) => Math.floor(rng() * n)

/** Fills a rectangle (clipped to the map). */
function fill(m: BattleMap, x0: number, y0: number, w: number, h: number, change: Partial<Cell>): BattleMap {
  let out = m
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (inBounds(out, x, y)) out = setCell(out, { x, y }, change)
  return out
}

/** A few random blobs of one terrain (or water) on floor squares. */
function scatter(m: BattleMap, rng: Rng, count: number, maxSide: number, change: Partial<Cell>): BattleMap {
  let out = m
  for (let i = 0; i < count; i++) {
    const w = 1 + randInt(rng, maxSide)
    const h = 1 + randInt(rng, maxSide)
    const x0 = randInt(rng, out.width)
    const y0 = randInt(rng, out.height)
    for (let y = y0; y < y0 + h; y++)
      for (let x = x0; x < x0 + w; x++) {
        const c = cellAt(out, x, y)
        if (c && c.terrain === 'floor') out = setCell(out, { x, y }, change)
      }
  }
  return out
}

/** Blob size of each feature (squares per side, at most). */
const FEATURE_SIDE: Record<MapFeature, number> = { wall: 2, heavy_cover: 1, partial_cover: 2, difficult: 3 }

/** Scatters the recipe's features over the floor squares: `per100` blobs per 100 squares each. */
function features(m: BattleMap, rng: Rng, recipe: BattleMapRecipe): BattleMap {
  let out = m
  const area = m.width * m.height
  for (const f of MAP_FEATURES) {
    const per100 = recipe.features[f] ?? 0
    if (per100 > 0) out = scatter(out, rng, Math.round((area * per100) / 100), FEATURE_SIDE[f], { terrain: f })
  }
  if (recipe.waterPatches > 0) out = scatter(out, rng, Math.round((area * recipe.waterPatches) / 100), 3, { water: true })
  return out
}

/** A walled room. */
function dungeonLayout(n: number): BattleMap {
  let m = emptyMap(n, n)
  m = fill(m, 0, 0, n, 1, { terrain: 'wall' })
  m = fill(m, 0, n - 1, n, 1, { terrain: 'wall' })
  m = fill(m, 0, 0, 1, n, { terrain: 'wall' })
  m = fill(m, n - 1, 0, 1, n, { terrain: 'wall' })
  return m
}

/** A street: buildings along the top and bottom, cut by alleys. */
function streetLayout(n: number, rng: Rng): BattleMap {
  let m = emptyMap(n, n)
  const band = Math.max(2, Math.round(n * 0.22))
  for (const y0 of [0, n - band]) {
    let x = 0
    while (x < n) {
      const w = 3 + randInt(rng, 5)
      m = fill(m, x, y0, w, band, { terrain: 'wall' })
      x += w
      const alley = 1 + randInt(rng, 2)
      m = fill(m, x, y0, alley, band, { terrain: 'floor' })
      x += alley
    }
  }
  return m
}

/** A pond (outdoors), a pool (dungeon) or a canal across the street. */
function pond(m: BattleMap, rng: Rng, layout: MapLayout): BattleMap {
  const n = m.width
  if (layout === 'street') {
    const band = Math.max(2, Math.round(n * 0.22))
    const y = band + randInt(rng, Math.max(1, n - 2 * band - 1))
    return fill(m, 0, y, n, 2, { water: true })
  }
  return scatter(m, rng, 1, layout === 'dungeon' ? Math.max(2, Math.round(n / 4)) : Math.max(3, Math.round(n / 3)), {
    water: true,
  })
}

/** Land columns on each side of a water-heavy map: left (the hero's side) and right. */
export function landColumns(n: number): { left: number; right: number } {
  return { left: Math.max(2, Math.floor(n * 0.2)), right: Math.max(1, Math.floor(n * 0.08)) }
}

/**
 * A water-heavy map (user: more than 70% water): everything between the land strips becomes open water;
 * the strips keep the map's own terrain.
 */
function flood(m: BattleMap): BattleMap {
  const { left, right } = landColumns(m.width)
  const cells = m.cells.map((c, i) => {
    const x = i % m.width
    return x >= left && x < m.width - right ? { terrain: 'floor' as Terrain, water: true } : { ...c, water: false }
  })
  return { ...m, cells }
}

export type MapOptions = { waterHeavy?: boolean }

/** A map from a terrain type's recipe, at a preset size. */
export function generateMap(recipe: BattleMapRecipe, size: MapSize, rng: Rng = defaultRng, options: MapOptions = {}): BattleMap {
  const n = MAP_SIZE_SQUARES[size]
  let m = recipe.layout === 'dungeon' ? dungeonLayout(n) : recipe.layout === 'street' ? streetLayout(n, rng) : emptyMap(n, n)
  m = features(m, rng, recipe)
  if (recipe.pondChance > 0 && rng() < recipe.pondChance) m = pond(m, rng, recipe.layout)
  return options.waterHeavy || recipe.waterHeavy ? flood(m) : m
}

// ---------------------------------------------------------------- placement

export type Placeable = { id: string; size: CreatureSize; movement: Movement }

export type Placement = {
  /** The map, with the hero's square cleared to floor if needed. */
  map: BattleMap
  hero: Pos
  /** Enemy id → top-left square (missing: no room). */
  enemies: Record<string, Pos>
  log: string[]
}

/** Squares connected to `from` through non-wall squares (8 directions). */
function connected(m: BattleMap, from: Pos): Set<number> {
  const seen = new Set<number>([cellIndex(m, from.x, from.y)])
  const queue = [from]
  while (queue.length) {
    const p = queue.pop()!
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const q = { x: p.x + dx, y: p.y + dy }
        const c = cellAt(m, q.x, q.y)
        if (!c || c.terrain === 'wall') continue
        const i = cellIndex(m, q.x, q.y)
        if (seen.has(i)) continue
        seen.add(i)
        queue.push(q)
      }
  }
  return seen
}

function shuffle<T>(items: T[], rng: Rng): T[] {
  const out = items.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = randInt(rng, i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * Places the hero on the left (the middle row, on land) and the enemies: the first one `squares` away (as close
 * as the map allows), the others around it, never nearer to the hero than it. Enemies stand where they can
 * stop (swim-only ones in water), reachable from the hero's side unless they fly or burrow; walkers prefer
 * land.
 */
export function placeCombatants(
  map: BattleMap,
  squares: number,
  enemies: readonly Placeable[],
  rng: Rng = defaultRng,
): Placement {
  const hero: Pos = { x: 1, y: Math.floor(map.height / 2) }
  let m = map
  const heroCell = cellAt(m, hero.x, hero.y)
  if (heroCell && (heroCell.terrain !== 'floor' || heroCell.water)) m = setCell(m, hero, { terrain: 'floor', water: false })
  const region = connected(m, hero)
  const heroBody: Body = { pos: hero, size: 'normal' }
  const taken = new Set<number>(bodyCells(heroBody).map((p) => cellIndex(m, p.x, p.y)))
  const placed: Record<string, Pos> = {}
  const log: string[] = []

  const candidates = (e: Placeable): Pos[] => {
    const side = footprint(e.size)
    const out: Pos[] = []
    for (let y = 0; y + side <= m.height; y++)
      for (let x = 0; x + side <= m.width; x++) {
        const p = { x, y }
        if (!canBodyStop(m, p, e.size, e.movement)) continue
        const cells = bodyCells({ pos: p, size: e.size })
        if (cells.some((c) => taken.has(cellIndex(m, c.x, c.y)))) continue
        const free = e.movement.mode === 'fly' || e.movement.mode === 'burrow'
        if (!free && e.movement.mode !== 'swim' && !cells.some((c) => region.has(cellIndex(m, c.x, c.y)))) continue
        out.push(p)
      }
    return shuffle(out, rng)
  }
  const landPenalty = (e: Placeable, p: Pos) =>
    e.movement.mode === 'walk' && bodyCells({ pos: p, size: e.size }).some((c) => cellAt(m, c.x, c.y)?.water) ? 1 : 0

  let leaderBody: Body | null = null
  for (const e of enemies) {
    const list = candidates(e)
    if (!list.length) {
      log.push(`No room on the map for one enemy (${e.id}).`)
      continue
    }
    const score = (p: Pos): number[] => {
      const body = { pos: p, size: e.size }
      if (!leaderBody) return [landPenalty(e, p), Math.abs(gap(heroBody, body) - squares)]
      const nearer = gap(heroBody, body) < gap(heroBody, leaderBody) ? 1 : 0
      return [landPenalty(e, p), nearer, gap(leaderBody, body)]
    }
    let best = list[0]
    let bestScore = score(best)
    for (const p of list) {
      const s = score(p)
      const better = s.findIndex((v, i) => v !== bestScore[i])
      if (better >= 0 && s[better] < bestScore[better]) {
        best = p
        bestScore = s
      }
    }
    placed[e.id] = best
    for (const c of bodyCells({ pos: best, size: e.size })) taken.add(cellIndex(m, c.x, c.y))
    if (!leaderBody) {
      leaderBody = { pos: best, size: e.size }
      const d = gap(heroBody, leaderBody) * SQUARE_FEET
      if (d !== squares * SQUARE_FEET) log.push(`The nearest enemy could only be placed ${d}' away.`)
    }
  }
  return { map: m, hero, enemies: placed, log }
}
