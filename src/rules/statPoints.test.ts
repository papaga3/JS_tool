import { describe, expect, it } from 'vitest'
import {
  MAX_RAISED_SCORE,
  canUntradeTraitPoint,
  emptyStatIncreases,
  raiseScoreProblem,
  remainingStatPoints,
  spentStatPoints,
  totalStatPoints,
} from './statPoints'

describe('stat points', () => {
  it('gives 2 stat points per traded trait point', () => {
    expect(totalStatPoints(0)).toBe(0)
    expect(totalStatPoints(1)).toBe(2)
    expect(totalStatPoints(3)).toBe(6)
  })

  it('counts points spent on abilities', () => {
    const inc = { ...emptyStatIncreases(), str: 1, wis: 2 }
    expect(spentStatPoints(inc)).toBe(3)
    expect(remainingStatPoints(2, inc)).toBe(1)
  })

  it('raises a score only with a point left, a score set, and below the cap', () => {
    expect(raiseScoreProblem(12, 1)).toBeNull()
    expect(raiseScoreProblem(12, 0)).toMatch(/No stat points/)
    expect(raiseScoreProblem(null, 5)).toMatch(/create a character/)
    expect(raiseScoreProblem(MAX_RAISED_SCORE, 5)).toMatch(/above 18/)
  })

  it('trades a trait point back only while its stat points are unspent', () => {
    expect(canUntradeTraitPoint(0, emptyStatIncreases())).toBe(false)
    expect(canUntradeTraitPoint(1, emptyStatIncreases())).toBe(true)
    expect(canUntradeTraitPoint(1, { ...emptyStatIncreases(), dex: 1 })).toBe(false)
    expect(canUntradeTraitPoint(2, { ...emptyStatIncreases(), dex: 1 })).toBe(true)
  })
})
