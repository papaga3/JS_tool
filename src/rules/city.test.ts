import { describe, expect, it } from 'vitest'
import type { Rng } from './dice'
import { decayCityHeat, leaveChance, newCity, rollHeatCheck, sameCityName, setCityHeat } from './city'

/** An RNG that makes rollDie(10) return the given faces in order. */
const d10 = (...faces: number[]): Rng => {
  let i = 0
  return () => (faces[i++] - 1) / 10
}

describe('city heat', () => {
  it('starts at its base heat and never goes negative', () => {
    expect(newCity({ name: '  Karsk ' }, 'k')).toEqual({ id: 'k', name: 'Karsk', heat: 0, baseHeat: 0 })
    expect(newCity({ name: 'Vel', heat: 2 }, 'v')).toEqual({ id: 'v', name: 'Vel', heat: 2, baseHeat: 2 })
    const city = newCity({ name: 'Karsk' })
    expect(setCityHeat(city, -2).heat).toBe(0)
    expect(setCityHeat(city, 3).heat).toBe(3)
    expect(setCityHeat(city, 0)).toBe(city)
  })

  it('decays by 1, not below the base heat', () => {
    const vel = { ...newCity({ name: 'Vel', heat: 2 }), heat: 4 }
    expect(decayCityHeat(vel).heat).toBe(3)
    expect(decayCityHeat(decayCityHeat(vel)).heat).toBe(2)
    expect(decayCityHeat(decayCityHeat(decayCityHeat(vel))).heat).toBe(2)
    // Lowered by hand below the base: decay doesn't raise it.
    const low = { ...vel, heat: 1 }
    expect(decayCityHeat(low)).toBe(low)
  })

  it('forces the hero out when 1d10 is below the heat', () => {
    const city = { ...newCity({ name: 'Karsk' }), heat: 4 }
    expect(rollHeatCheck(city, d10(3)).mustLeave).toBe(true)
    expect(rollHeatCheck(city, d10(4)).mustLeave).toBe(false) // equal is not below
    expect(rollHeatCheck(newCity({ name: 'Karsk' }), d10(1)).mustLeave).toBe(false) // heat 0 never
    expect(rollHeatCheck(city, d10(3)).log).toContain('1d10 = 3 vs heat 4')
  })

  it('gives the chance of having to leave', () => {
    expect(leaveChance(0)).toBe(0)
    expect(leaveChance(1)).toBe(0)
    expect(leaveChance(4)).toBeCloseTo(0.3)
    expect(leaveChance(11)).toBe(1)
    expect(leaveChance(20)).toBe(1)
  })

  it('matches city names loosely', () => {
    expect(sameCityName('Karsk', ' karsk ')).toBe(true)
    expect(sameCityName('Karsk', 'Vel')).toBe(false)
  })
})
