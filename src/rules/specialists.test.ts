import { describe, expect, it } from 'vitest'
import {
  allSpecialists,
  describeSpecialist,
  findSpecialist,
  specialistRollModifier,
  totalSpecialistStatBonus,
  unknownRollTypes,
} from './specialists'

const hire = (...keys: string[]) => keys.map((key, i) => ({ id: String(i), key }))

describe('specialist data', () => {
  it('only references rolls defined in rolls.json', () => {
    expect(unknownRollTypes()).toEqual([])
  })
  it('has unique keys', () => {
    expect(new Set(allSpecialists().map((s) => s.key)).size).toBe(allSpecialists().length)
  })
})

describe('stat bonuses', () => {
  it('porters add capacity, and stack', () => {
    expect(totalSpecialistStatBonus(hire('porter'), 'capacity')).toBe(20)
    expect(totalSpecialistStatBonus(hire('porter', 'porter', 'guide'), 'capacity')).toBe(40)
    expect(totalSpecialistStatBonus([], 'capacity')).toBe(0)
  })
})

describe('roll bonuses', () => {
  it('applies a helping specialist and ignores others', () => {
    expect(specialistRollModifier(hire('guide'), 'survival_roll')).toEqual({ source: 'guide', amount: 2 })
    expect(specialistRollModifier(hire('guide', 'porter'), 'history_roll')).toBeNull()
  })
  it("doesn't stack: two specialists for the same roll still give the best single bonus", () => {
    expect(specialistRollModifier(hire('guide', 'physician'), 'survival_roll')?.amount).toBe(2)
  })
})

describe('describeSpecialist', () => {
  it('summarises bonuses', () => {
    expect(describeSpecialist(findSpecialist('guide')!)).toBe('+2 to survival, perception rolls')
    expect(describeSpecialist(findSpecialist('porter')!)).toBe('+20 lb capacity')
  })
})
