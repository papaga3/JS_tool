import { rollDie, type DiceRoll, type Rng, defaultRng } from './dice'

/** The lowest threat level an adventure can have. */
export const MIN_THREAT = 1

/** Clamps a threat level to at least MIN_THREAT (and makes it a whole number). */
export function clampThreat(threat: number): number {
  return Math.max(MIN_THREAT, Math.floor(threat))
}

export type RandomThreat = {
  /** The two d4 faces: shift = first − second. */
  first: number
  second: number
  /** −3 … +3. */
  shift: number
  /** level + shift, at least MIN_THREAT. */
  threat: number
}

export type ThreatOptions = {
  /** Option 1: the threat equals the hero's level. */
  byLevel: number
  /** Option 2: level + (1d4 − 1d4), at least 1. */
  random: RandomThreat
}

/**
 * The two threat levels offered when a new adventure is created (user rule, 2026-11-13):
 * the hero's level, or the level shifted by 2d4 (first die − second die, i.e. −3 … +3), minimum 1.
 * The player picks one. Roll this once per "new adventure" screen so it can't be rerolled.
 */
export function rollThreatOptions(level: number, rng: Rng = defaultRng): ThreatOptions {
  const first = rollDie(4, rng)
  const second = rollDie(4, rng)
  const shift = first - second
  return {
    byLevel: clampThreat(level),
    random: { first, second, shift, threat: clampThreat(level + shift) },
  }
}

/** A parsed threat expression: at most one dice term plus a flat modifier. */
export type ThreatExpr = {
  dice: { count: number; sides: number } | null
  modifier: number
}

/**
 * Parses an expression that may use T (the threat level), with T already substituted:
 * - T as a dice count: "Td4" → 4d4, "2Td4" → 8d4
 * - T as a term: "T+6" → 10, "1d6+T" → 1d6+4, "T-1", "2T+1" → 9 (a whole-number multiple of T)
 * Plain numbers and dice ("2d6+1") work too. **T can never be a die size** ("1dT" → null), and
 * only one dice term is allowed (a sign before it is not). Spaces and case are ignored.
 * Null when the text can't be parsed.
 */
export function parseThreatExpr(text: string, threat: number): ThreatExpr | null {
  const t = clampThreat(threat)
  const src = text.replace(/\s+/g, '')
  if (!src) return null
  const terms = src.match(/[+-]?[^+-]+/g)
  if (!terms || terms.join('') !== src) return null
  let dice: ThreatExpr['dice'] = null
  let modifier = 0
  for (const [i, raw] of terms.entries()) {
    const sign = raw.startsWith('-') ? -1 : 1
    const body = raw.replace(/^[+-]/, '')
    const d = /^(\d*T|\d*)d(\d+)$/i.exec(body)
    const k = /^(\d*)T$/i.exec(body)
    if (d) {
      if (dice || sign < 0 || (i > 0 && !raw.startsWith('+'))) return null
      const count = threatTerm(d[1], t) ?? (d[1] ? Number(d[1]) : 1)
      if (count < 1) return null
      dice = { count, sides: Number(d[2]) }
    } else if (k) {
      modifier += sign * threatTerm(body, t)!
    } else if (/^\d+$/.test(body)) {
      modifier += sign * Number(body)
    } else {
      return null // includes "1dT": T is never a die size
    }
  }
  return { dice, modifier }
}

/** "T" → t, "2T" → 2t; null when the text isn't a T term. */
function threatTerm(text: string, t: number): number | null {
  const m = /^(\d*)T$/i.exec(text)
  return m ? (m[1] ? Number(m[1]) : 1) * t : null
}

/** Formats a parsed expression: "4d4", "1d6+4", "3d6-1", or just the number ("10"). */
export function formatThreatExpr({ dice, modifier }: ThreatExpr): string {
  if (!dice) return String(modifier)
  const mod = modifier > 0 ? `+${modifier}` : modifier < 0 ? `${modifier}` : ''
  return `${dice.count}d${dice.sides}${mod}`
}

/** Substitutes T and folds the constants: "Td4" at T 4 → "4d4", "1d6+T" → "1d6+4", "T+6" → "10". */
export function resolveThreatDice(text: string, threat: number): string | null {
  const expr = parseThreatExpr(text, threat)
  return expr ? formatThreatExpr(expr) : null
}

/** A fixed value scaled by T, e.g. a monster stat "T+6" at T 4 → 10. Null if it has dice or can't be parsed. */
export function threatValue(text: string, threat: number): number | null {
  const expr = parseThreatExpr(text, threat)
  return expr && !expr.dice ? expr.modifier : null
}

/** Rolls an expression that may use T. A dice-free one ("T+6") rolls no dice and totals its value. */
export function rollThreatDice(text: string, threat: number, rng: Rng = defaultRng): DiceRoll | null {
  const expr = parseThreatExpr(text, threat)
  if (!expr) return null
  const rolls = expr.dice ? Array.from({ length: expr.dice.count }, () => rollDie(expr.dice!.sides, rng)) : []
  return {
    dice: formatThreatExpr(expr),
    rolls,
    modifier: expr.modifier,
    total: rolls.reduce((a, b) => a + b, 0) + expr.modifier,
  }
}
