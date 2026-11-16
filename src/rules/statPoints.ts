// Stat points: a trait point can be traded for stat points, which raise ability scores.
// Pure logic; the sheet stores how many trait points were traded and how much each score was raised.

import { ABILITIES, type Ability } from '../character/character'

/** Stat points gained for each trait point traded. */
export const STAT_POINTS_PER_TRAIT_POINT = 1
/** Lowest hero level that may trade a trait point for stat points (user, 2026-11-16). */
export const MIN_LEVEL_TO_TRADE = 3
/** Highest score a stat point can raise an ability to (the modifier tables stop at 18). */
export const MAX_RAISED_SCORE = 18

/** Stat points raised into each ability (missing = 0). */
export type StatIncreases = Record<Ability, number>

export const emptyStatIncreases = (): StatIncreases => ({ str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 })

export const totalStatPoints = (tradedTraitPoints: number) =>
  Math.max(0, tradedTraitPoints) * STAT_POINTS_PER_TRAIT_POINT

export const spentStatPoints = (inc: StatIncreases) =>
  ABILITIES.reduce((sum, a) => sum + Math.max(0, inc[a] ?? 0), 0)

/** Unspent stat points (negative if a save was edited by hand or predates the 1:1 trade rate). */
export const remainingStatPoints = (tradedTraitPoints: number, inc: StatIncreases) =>
  totalStatPoints(tradedTraitPoints) - spentStatPoints(inc)

/** Why the score can't be raised by a stat point, or null if it can. */
export function raiseScoreProblem(score: number | null, remaining: number): string | null {
  if (score === null) return 'No score yet: create a character first'
  if (score >= MAX_RAISED_SCORE) return `Scores can't go above ${MAX_RAISED_SCORE}`
  if (remaining < 1) return 'No stat points left: trade a trait point for stat points'
  return null
}

/** Why a trait point can't be traded for stat points now, or null if it can. */
export function tradeTraitPointProblem(level: number, remainingTraitPoints: number): string | null {
  if (level < MIN_LEVEL_TO_TRADE) return `Heroes can trade trait points for stat points from level ${MIN_LEVEL_TO_TRADE}`
  if (remainingTraitPoints < 1) return 'No trait points left'
  return null
}

/** Whether a trait point traded for stat points can be traded back (its stat points are unspent). */
export const canUntradeTraitPoint = (tradedTraitPoints: number, inc: StatIncreases) =>
  tradedTraitPoints > 0 && remainingStatPoints(tradedTraitPoints, inc) >= STAT_POINTS_PER_TRAIT_POINT
