import { hexToOffset, mapBounds, type Hex, type MapSize } from './hex'
import type { Zone } from './terrains'

/**
 * Climate zones of the world map (DESIGN_NOTES "Climate zones"; the user left the algorithm to Claude).
 * Two smooth, seeded noise fields over the rectangle:
 * - temperature: latitude (north cold, south hot) plus low-frequency noise, so borders wander;
 * - moisture: independent low-frequency noise, so dry land forms a few large regions.
 * Percentile cuts over every hex of the map give the exact shares: coldest 20 % → cold; of the rest, the
 * driest hexes making up 20 % of the map → dry; then the warmest 30 % of the map → tropical; the last 30 %
 * → temperate. The cuts are stored with the seed, so any hex's zone is known before its terrain exists.
 */

export const ZONE_SHARES = { cold: 0.2, dry: 0.2, tropical: 0.3, temperate: 0.3 } as const

export type ClimateCuts = {
  /** temperature < cold → cold */
  cold: number
  /** (not cold) moisture < dry → dry */
  dry: number
  /** (not cold, not dry) temperature ≥ tropical → tropical; else temperate */
  tropical: number
}

/** 32-bit integer hash of a lattice point and a seed (deterministic noise). */
function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2246822519)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

const smooth = (t: number): number => t * t * (3 - 2 * t)

/** Value noise in [0, 1) at (x, y), lattice spacing `scale`. */
function valueNoise(x: number, y: number, scale: number, seed: number): number {
  const fx = x / scale
  const fy = y / scale
  const x0 = Math.floor(fx)
  const y0 = Math.floor(fy)
  const tx = smooth(fx - x0)
  const ty = smooth(fy - y0)
  const a = hash(x0, y0, seed)
  const b = hash(x0 + 1, y0, seed)
  const c = hash(x0, y0 + 1, seed)
  const d = hash(x0 + 1, y0 + 1, seed)
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty
}

/** Two octaves of value noise, centred on 0 (about −0.5 … 0.5). */
function fractal(x: number, y: number, size: MapSize, seed: number): number {
  const big = Math.max(8, Math.max(size.width, size.height) / 4)
  return valueNoise(x, y, big, seed) * 0.7 + valueNoise(x, y, big / 3, seed + 101) * 0.3 - 0.5
}

/** Temperature of a hex: 0 at the north edge, 1 at the south edge, plus noise. */
export function temperatureAt(h: Hex, size: MapSize, seed: number): number {
  const { col, row } = hexToOffset(h)
  const b = mapBounds(size)
  const latitude = size.height > 1 ? (row - b.minRow) / (size.height - 1) : 0.5
  return latitude + fractal(col, row, size, seed) * 0.6
}

export function moistureAt(h: Hex, size: MapSize, seed: number): number {
  const { col, row } = hexToOffset(h)
  return fractal(col + 7919, row - 3571, size, seed ^ 0x5bd1e995)
}

/** Value at fraction `q` (0–1) of a sorted array. */
const quantile = (sorted: Float64Array, q: number): number =>
  sorted.length ? sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * sorted.length)))] : 0

/** Computes the percentile cuts for a map size and seed (visits every hex once). */
export function computeClimateCuts(size: MapSize, seed: number): ClimateCuts {
  const b = mapBounds(size)
  const n = size.width * size.height
  const temps = new Float64Array(n)
  const moist = new Float64Array(n)
  let k = 0
  for (let row = b.minRow; row <= b.maxRow; row++) {
    for (let col = b.minCol; col <= b.maxCol; col++) {
      const h = { i: col - (row - (row & 1)) / 2, j: row }
      temps[k] = temperatureAt(h, size, seed)
      moist[k] = moistureAt(h, size, seed)
      k++
    }
  }
  const sortedT = Float64Array.from(temps).sort()
  const cold = quantile(sortedT, ZONE_SHARES.cold)

  // Dry: the driest hexes among the non-cold ones, 20 % of the whole map.
  const warmMoist: number[] = []
  for (let x = 0; x < n; x++) if (temps[x] >= cold) warmMoist.push(moist[x])
  const sortedM = Float64Array.from(warmMoist).sort()
  const dry = quantile(sortedM, sortedM.length ? (ZONE_SHARES.dry * n) / sortedM.length : 0)

  // Tropical: the warmest of what is left, 30 % of the map.
  const rest: number[] = []
  for (let x = 0; x < n; x++) if (temps[x] >= cold && moist[x] >= dry) rest.push(temps[x])
  const sortedR = Float64Array.from(rest).sort()
  const tropical = quantile(sortedR, sortedR.length ? 1 - (ZONE_SHARES.tropical * n) / sortedR.length : 1)
  return { cold, dry, tropical }
}

export function zoneAt(h: Hex, size: MapSize, seed: number, cuts: ClimateCuts): Zone {
  const t = temperatureAt(h, size, seed)
  if (t < cuts.cold) return 'cold'
  if (moistureAt(h, size, seed) < cuts.dry) return 'dry'
  return t >= cuts.tropical ? 'tropical' : 'temperate'
}
