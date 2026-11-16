import { describe, expect, it } from 'vitest'
import {
  MAX_RAISED_SCORE,
  canUntradeTraitPoint,
  emptyStatIncreases,
  raiseScoreProblem,
  remainingStatPoints,
  spentStatPoints,
  totalStatPoints,
  tradeTraitPointProblem,
} from './statPoints'

describe('stat points', () => {
  it('gives 1 stat point per traded trait point', () => {
    expect(totalStatPoints(0)).toBe(0)
    expect(totalStatPoints(1)).toBe(1)
    expect(totalStatPoints(3)).toBe(3)
  })

  it('counts points spent on abilities', () => {
    const inc = { ...emptyStatIncreases(), str: 1, wis: 2 }
    expect(spentStatPoints(inc)).toBe(3)
    expect(remainingStatPoints(4, inc)).toBe(1)
  })

  it('raises a score only with a point left, a score set, and below the cap', () => {
    expect(raiseScoreProblem(12, 1)).toBeNull()
    expect(raiseScoreProblem(12, 0)).toMatch(/No stat points/)
    expect(raiseScoreProblem(null, 5)).toMatch(/create a character/)
    expect(raiseScoreProblem(MAX_RAISED_SCORE, 5)).toMatch(/above 18/)
  })

  it('trades a trait point for stat points only from level 3, with a trait point left', () => {
    expect(tradeTraitPointProblem(2, 5)).toMatch(/level 3/)
    expect(tradeTraitPointProblem(3, 0)).toMatch(/No trait points/)
    expect(tradeTraitPointProblem(3, 1)).toBeNull()
  })

  it('trades a trait point back only while its stat points are unspent', () => {
    expect(canUntradeTraitPoint(0, emptyStatIncreases())).toBe(false)
    expect(canUntradeTraitPoint(1, emptyStatIncreases())).toBe(true)
    expect(canUntradeTraitPoint(1, { ...emptyStatIncreases(), dex: 1 })).toBe(false)
    expect(canUntradeTraitPoint(2, { ...emptyStatIncreases(), dex: 1 })).toBe(true)
    expect(canUntradeTraitPoint(2, { ...emptyStatIncreases(), dex: 2 })).toBe(false)
  })
})
