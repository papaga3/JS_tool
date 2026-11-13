import { describe, expect, it } from 'vitest'
import type { Rng } from './dice'
import { clampThreat, resolveThreatDice, rollThreatDice, rollThreatOptions, threatValue } from './threat'

/** An RNG that makes rollDie(4) return the given faces in order. */
const d4Faces = (...faces: number[]): Rng => {
  let i = 0
  return () => (faces[i++] - 1) / 4
}

describe('rollThreatOptions', () => {
  it('offers the level and level + (first − second)', () => {
    expect(rollThreatOptions(4, d4Faces(4, 1))).toEqual({
      byLevel: 4,
      random: { first: 4, second: 1, shift: 3, threat: 7 },
    })
    expect(rollThreatOptions(4, d4Faces(1, 4)).random).toEqual({ first: 1, second: 4, shift: -3, threat: 1 })
    expect(rollThreatOptions(4, d4Faces(2, 2)).random.threat).toBe(4)
  })

  it('never goes below 1', () => {
    expect(rollThreatOptions(1, d4Faces(1, 4)).random.threat).toBe(1)
    expect(rollThreatOptions(2, d4Faces(1, 3)).random.threat).toBe(1)
    expect(clampThreat(0)).toBe(1)
  })
})

describe('threat expressions', () => {
  it('uses T as a dice count', () => {
    expect(resolveThreatDice('Td4', 4)).toBe('4d4')
    expect(resolveThreatDice('td6+2', 3)).toBe('3d6+2')
    expect(resolveThreatDice('2d6', 5)).toBe('2d6')
  })

  it('uses T as a modifier or a value', () => {
    expect(resolveThreatDice('1d6 + T', 4)).toBe('1d6+4')
    expect(resolveThreatDice('1d6-T', 2)).toBe('1d6-2')
    expect(resolveThreatDice('Td4+T', 3)).toBe('3d4+3')
    expect(threatValue('T + 6', 4)).toBe(10)
    expect(threatValue('T-1', 3)).toBe(2)
    expect(threatValue('7', 3)).toBe(7)
    expect(threatValue('1d6+T', 3)).toBeNull()
  })

  it('multiplies T by a whole number (2T)', () => {
    expect(threatValue('2T', 4)).toBe(8)
    expect(threatValue('2T + 1', 4)).toBe(9)
    expect(threatValue('T + 2T - 3', 4)).toBe(9)
    expect(resolveThreatDice('1d6+2T', 3)).toBe('1d6+6')
    expect(resolveThreatDice('2Td4', 3)).toBe('6d4')
    expect(resolveThreatDice('0Td4', 3)).toBeNull()
    expect(resolveThreatDice('1d2T', 3)).toBeNull()
  })

  it('rejects T as a die size and bad input', () => {
    expect(resolveThreatDice('1dT', 4)).toBeNull()
    expect(resolveThreatDice('dT', 4)).toBeNull()
    expect(resolveThreatDice('1d6+1d4', 4)).toBeNull()
    expect(resolveThreatDice('-1d6', 4)).toBeNull()
    expect(resolveThreatDice('', 4)).toBeNull()
    expect(resolveThreatDice('T*2', 4)).toBeNull()
  })

  it('rolls T dice', () => {
    expect(rollThreatDice('Td4', 3, d4Faces(1, 2, 3))).toMatchObject({ dice: '3d4', rolls: [1, 2, 3], total: 6 })
    expect(rollThreatDice('1d4+T', 3, d4Faces(2))).toMatchObject({ dice: '1d4+3', rolls: [2], total: 5 })
    expect(rollThreatDice('T+6', 4)).toMatchObject({ dice: '10', rolls: [], total: 10 })
  })
})
