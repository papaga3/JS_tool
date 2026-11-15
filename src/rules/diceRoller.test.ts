import { describe, expect, it } from 'vitest'
import { checkBreakdown, parseDiceExpression, rollDiceExpression } from './diceRoller'
import { findRoll, resolveRoll } from './rolls'
import type { Rng } from './dice'

/** An RNG that makes rollDie produce the given faces: each entry is [face, sides]. */
function dice(...faces: [number, number][]): Rng {
  let i = 0
  return () => {
    if (i >= faces.length) throw new Error('ran out of scripted dice')
    const [face, sides] = faces[i++]
    return (face - 0.5) / sides
  }
}

describe('rollDiceExpression', () => {
  it('spells out each die and the bonus: 1d4 + 2', () => {
    const r = rollDiceExpression('1d4 + 2', dice([3, 4]))
    expect(r).toMatchObject({ expression: '1d4+2', total: 5, breakdown: '3 + 2 = 5' })
  })

  it('every die of several dice terms, then negative bonuses', () => {
    const r = rollDiceExpression('2d6 + 1d4 - 1', dice([1, 6], [2, 6], [2, 4]))
    expect(r).toMatchObject({ total: 4, breakdown: '1 + 2 + 2 - 1 = 4' })
  })

  it('a die can be subtracted, and "d20" means 1d20', () => {
    expect(rollDiceExpression('d20 - 1d4', dice([15, 20], [3, 4]))).toMatchObject({
      expression: '1d20-1d4',
      breakdown: '15 - 3 = 12',
      total: 12,
    })
  })

  it('a single die or a plain number', () => {
    expect(rollDiceExpression('1d8', dice([7, 8]))).toMatchObject({ breakdown: '7 = 7', total: 7 })
    expect(rollDiceExpression('-3', dice())).toMatchObject({ breakdown: '-3 = -3', total: -3 })
  })

  it('explains what it cannot read', () => {
    expect(parseDiceExpression('')).toHaveProperty('error')
    expect(parseDiceExpression('1d')).toHaveProperty('error')
    expect(parseDiceExpression('2x6')).toHaveProperty('error')
    expect(parseDiceExpression('1d6++2')).toHaveProperty('error')
    expect(parseDiceExpression('1000d6')).toHaveProperty('error')
    expect(parseDiceExpression('1d0')).toHaveProperty('error')
  })
})

describe('checkBreakdown', () => {
  const nature = findRoll('nature_roll')!

  it('2d8, then each modifier', () => {
    const r = resolveRoll({
      roll: nature,
      modifiers: [
        { source: 'intelligence', amount: 1 },
        { source: 'Scholar', amount: 2 },
      ],
      dc: 11,
      rng: dice([3, 8], [6, 8]),
    })
    expect(checkBreakdown(r)).toBe('3 + 6 + 1 + 2 = 12')
    expect(r.success).toBe(true)
  })

  it('a negative modifier is subtracted', () => {
    const r = resolveRoll({ roll: nature, modifiers: [{ source: 'intelligence', amount: -1 }], rng: dice([4, 8], [4, 8]) })
    expect(checkBreakdown(r)).toBe('4 + 4 - 1 = 7')
  })

  it('advantage shows the kept throw', () => {
    const r = resolveRoll({ roll: nature, modifiers: [], mode: 'advantage', rng: dice([1, 8], [2, 8], [5, 8], [6, 8]) })
    expect(checkBreakdown(r)).toBe('5 + 6 = 11')
  })
})
