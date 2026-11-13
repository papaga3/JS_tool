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
