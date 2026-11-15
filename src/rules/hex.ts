/**
 * Hex grid maths for the world map (DESIGN_NOTES "World map generation"). Hexes are **pointy-top** and use
 * **cube coordinates (i, j, k)** with i + j + k = 0; the hero spawns at (0, 0, 0), the middle of the map.
 * Only i and j are stored (k = −i − j). The map is a rectangle of `width` columns × `height` rows
 * ("odd-r" offset layout) centred on the origin.
 */

export type Hex = { i: number; j: number }

export const ORIGIN: Hex = { i: 0, j: 0 }

/** k, the third cube coordinate. */
export const hexK = (h: Hex): number => -h.i - h.j

/** A stable string key ("i,j") for maps and saves. */
export const hexKey = (h: Hex): string => `${h.i},${h.j}`

export function parseHexKey(key: string): Hex | null {
  const m = /^(-?\d+),(-?\d+)$/.exec(key)
  return m ? { i: Number(m[1]), j: Number(m[2]) } : null
}

export const sameHex = (a: Hex, b: Hex): boolean => a.i === b.i && a.j === b.j

/** The 6 cube directions, in order around the hex. */
const DIRECTIONS: readonly Hex[] = [
  { i: 1, j: 0 },
  { i: 1, j: -1 },
  { i: 0, j: -1 },
  { i: -1, j: 0 },
  { i: -1, j: 1 },
  { i: 0, j: 1 },
]

export const hexNeighbors = (h: Hex): Hex[] => DIRECTIONS.map((d) => ({ i: h.i + d.i, j: h.j + d.j }))

export function hexDistance(a: Hex, b: Hex): number {
  const di = a.i - b.i
  const dj = a.j - b.j
  return Math.max(Math.abs(di), Math.abs(dj), Math.abs(di + dj))
}

/** The hexes exactly `r` steps from `center` (just the center for r = 0). */
export function hexRing(center: Hex, r: number): Hex[] {
  if (r === 0) return [center]
  const out: Hex[] = []
  // Start r steps in direction 4, then walk r steps along each direction.
  let h = { i: center.i + DIRECTIONS[4].i * r, j: center.j + DIRECTIONS[4].j * r }
  for (let side = 0; side < 6; side++) {
    for (let step = 0; step < r; step++) {
      out.push(h)
      h = { i: h.i + DIRECTIONS[side].i, j: h.j + DIRECTIONS[side].j }
    }
  }
  return out
}

/** Every hex within `r` of `center`, ring by ring outward. */
export function hexesWithin(center: Hex, r: number): Hex[] {
  const out: Hex[] = []
  for (let n = 0; n <= r; n++) out.push(...hexRing(center, n))
  return out
}

/** Offset (column, row) of a hex: pointy-top, odd rows shifted right. The origin is (0, 0). */
export function hexToOffset(h: Hex): { col: number; row: number } {
  const row = h.j
  const col = h.i + (row - (row & 1)) / 2
  return { col, row }
}

export function offsetToHex(col: number, row: number): Hex {
  return { i: col - (row - (row & 1)) / 2, j: row }
}

export type MapSize = { width: number; height: number }

/** Column and row ranges of a map centred on the origin (e.g. 350 → −175 … 174). */
export function mapBounds(size: MapSize): { minCol: number; maxCol: number; minRow: number; maxRow: number } {
  const minCol = -Math.floor(size.width / 2)
  const minRow = -Math.floor(size.height / 2)
  return { minCol, maxCol: minCol + size.width - 1, minRow, maxRow: minRow + size.height - 1 }
}

export function inMap(h: Hex, size: MapSize): boolean {
  const { col, row } = hexToOffset(h)
  const b = mapBounds(size)
  return col >= b.minCol && col <= b.maxCol && row >= b.minRow && row <= b.maxRow
}

/** Pixel centre of a hex (pointy-top) for a hex of the given radius (centre to corner). */
export function hexToPixel(h: Hex, radius: number): { x: number; y: number } {
  return { x: radius * Math.sqrt(3) * (h.i + h.j / 2), y: radius * 1.5 * h.j }
}

/** The hex under a pixel (inverse of hexToPixel, rounded to the nearest hex). */
export function pixelToHex(x: number, y: number, radius: number): Hex {
  const fi = ((Math.sqrt(3) / 3) * x - (1 / 3) * y) / radius
  const fj = ((2 / 3) * y) / radius
  return roundHex(fi, fj)
}

function roundHex(fi: number, fj: number): Hex {
  const fk = -fi - fj
  let i = Math.round(fi)
  let j = Math.round(fj)
  const k = Math.round(fk)
  const di = Math.abs(i - fi)
  const dj = Math.abs(j - fj)
  const dk = Math.abs(k - fk)
  if (di > dj && di > dk) i = -j - k
  else if (dj > dk) j = -i - k
  return { i, j }
}
