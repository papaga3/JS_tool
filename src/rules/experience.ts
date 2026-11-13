import experienceCurve from '../../experience_curve.json'
import flags from '../../flags.json'

/**
 * XP_CURVE[i] = total (cumulative) XP needed to reach level i.
 * Index 0 is unused (there is no level 0).
 */
export const XP_CURVE: readonly number[] = experienceCurve

/** Last level listed explicitly in the curve (currently 10). */
const LAST_CURVE_LEVEL = XP_CURVE.length - 1
/** Past the end of the curve, each further level needs this much more XP than the previous one. */
export const XP_PER_LEVEL_BEYOND_CURVE = 11

export const MIN_LEVEL = 1
/** Maximum level, from flags.json `max_level`. */
export const MAX_LEVEL: number = flags.max_level

/**
 * Cumulative XP needed to reach `level` (no max-level clamp).
 * Inside the curve it's read from the table; beyond it, +11 XP per level,
 * e.g. level 11 = 54 + 11 = 65, level 12 = 76.
 */
function xpRequirement(level: number): number {
  if (level <= LAST_CURVE_LEVEL) return XP_CURVE[level]
  return XP_CURVE[LAST_CURVE_LEVEL] + XP_PER_LEVEL_BEYOND_CURVE * (level - LAST_CURVE_LEVEL)
}

/** Highest level whose XP requirement is met, between MIN_LEVEL and MAX_LEVEL. */
export function levelForXp(xp: number): number {
  let level = MIN_LEVEL
  while (level < MAX_LEVEL && xp >= xpRequirement(level + 1)) level++
  return level
}

/** XP needed to reach `level` (clamped to the valid range). */
export function xpForLevel(level: number): number {
  const clamped = Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, Math.trunc(level)))
  return xpRequirement(clamped)
}

/** XP needed for the level after `level`, or null at the maximum level. */
export function xpForNextLevel(level: number): number | null {
  return level >= MAX_LEVEL ? null : xpForLevel(level + 1)
}

/** Parses typed XP: a whole number ≥ 0, otherwise null. */
export function parseXp(raw: string): number | null {
  const trimmed = raw.trim()
  return /^\d+$/.test(trimmed) ? Number(trimmed) : null
}
