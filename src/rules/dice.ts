/** Returns a float in [0, 1), like Math.random. Injectable so rolls can be tested. */
export type Rng = () => number

export const defaultRng: Rng = Math.random

/** One roll of a die with `sides` faces: an integer from 1 to sides. */
export function rollDie(sides: number, rng: Rng = defaultRng): number {
  return Math.floor(rng() * sides) + 1
}

export type DiceRoll = {
  /** The expression rolled, e.g. "1d6+1". */
  dice: string
  /** Each die's face. */
  rolls: number[]
  modifier: number
  total: number
}

/** Rolls a dice expression like "1d6+1" or "3d6". Null if it can't be parsed. */
export function rollDice(text: string, rng: Rng = defaultRng): DiceRoll | null {
  const m = /^\s*(\d*)d(\d+)\s*([+-]\s*\d+)?\s*$/i.exec(text)
  if (!m) return null
  const count = m[1] ? Number(m[1]) : 1
  const sides = Number(m[2])
  const modifier = m[3] ? Number(m[3].replace(/\s/g, '')) : 0
  const rolls = Array.from({ length: count }, () => rollDie(sides, rng))
  return { dice: text.trim(), rolls, modifier, total: rolls.reduce((a, b) => a + b, 0) + modifier }
}

/** A small deterministic RNG (mulberry32) for tests and seeded generation. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Shuffles a copy of `items` (Fisher–Yates). */
export function shuffled<T>(items: readonly T[], rng: Rng = defaultRng): T[] {
  const out = [...items]
  for (let n = out.length - 1; n > 0; n--) {
    const m = Math.floor(rng() * (n + 1))
    ;[out[n], out[m]] = [out[m], out[n]]
  }
  return out
}

/** Picks one entry by weight (weights ≤ 0 never win). Null if nothing has weight. */
export function weightedPick<T>(entries: readonly { item: T; weight: number }[], rng: Rng = defaultRng): T | null {
  const total = entries.reduce((s, e) => s + Math.max(0, e.weight), 0)
  if (total <= 0) return null
  let roll = rng() * total
  for (const e of entries) {
    if (e.weight <= 0) continue
    roll -= e.weight
    if (roll < 0) return e.item
  }
  return entries.filter((e) => e.weight > 0).at(-1)?.item ?? null
}
