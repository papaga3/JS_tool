import { describe, expect, it } from 'vitest'
import {
  buildNewCharacter,
  describeAbilityRoll,
  rollAbilityScore,
  rollAbilityScores,
  rollStartingMoney,
  startingClassStats,
  startingSpellChoices,
  startingSpellCount,
  suggestedOrder,
} from './characterCreation'
import { CLASSES, classKeyAbilities, findClass } from './classes'
import type { Rng } from './dice'

/** RNG making successive d6 rolls come up as the given faces. */
const d6s = (...faces: number[]): Rng => {
  let i = 0
  return () => (faces[i++] - 1) / 6
}

describe('ability rolls: 4d6 drop lowest', () => {
  it('drops the lowest die (the first if tied)', () => {
    const r = rollAbilityScore(d6s(3, 6, 1, 5))
    expect(r).toEqual({ dice: [3, 6, 1, 5], dropped: 2, total: 14, raised: false })
    expect(describeAbilityRoll(r)).toBe('4d6 drop lowest: 3+6+5 (dropped 1) = 14')
    expect(rollAbilityScore(d6s(2, 2, 4, 4)).dropped).toBe(0)
  })
  it('if no roll reaches 16, the (first) highest roll becomes 16', () => {
    // totals: 15, 13, 12, 11, 9, 15
    const rolls = rollAbilityScores(d6s(5, 5, 5, 1, 5, 4, 4, 1, 4, 4, 4, 1, 4, 4, 3, 1, 3, 3, 3, 1, 5, 5, 5, 1))
    expect(rolls.map((r) => r.total)).toEqual([16, 13, 12, 11, 9, 15])
    expect(rolls[0].raised).toBe(true)
    expect(describeAbilityRoll(rolls[0])).toMatch(/= 15 → 16/)
  })
  it('leaves the rolls alone when one is already 16 or more', () => {
    // totals: 16, 3, 3, 3, 3, 3
    const rolls = rollAbilityScores(d6s(6, 5, 5, 1, ...Array(20).fill(1)))
    expect(rolls.map((r) => r.total)).toEqual([16, 3, 3, 3, 3, 3])
    expect(rolls.some((r) => r.raised)).toBe(false)
  })
  it('always gives 3–18 with at least one 16+', () => {
    for (let n = 0; n < 200; n++) {
      const totals = rollAbilityScores().map((r) => r.total)
      expect(Math.max(...totals)).toBeGreaterThanOrEqual(16)
      for (const t of totals) expect(t >= 3 && t <= 18).toBe(true)
    }
  })
})

describe('stat guidance', () => {
  it('suggested order puts the highest rolls in the class key abilities', () => {
    const rolls = [10, 16, 8, 14, 12, 9].map((total) => ({ dice: [], dropped: 0, total, raised: false }))
    const order = suggestedOrder(rolls, classKeyAbilities(findClass('Fighter'))) // Str, Con, Dex first
    const scores = order.map((i) => rolls[i].total) // in ability order: Str, Dex, Con, Int, Wis, Cha
    expect(scores).toEqual([16, 12, 14, 10, 9, 8])
  })
  it('every class in the JSON has key abilities', () => {
    for (const c of CLASSES) expect(classKeyAbilities(c).length).toBeGreaterThan(0)
  })
})

describe('starting money and class stats', () => {
  it('3d6 × 10 gp, in cp', () => {
    expect(rollStartingMoney(d6s(1, 2, 3))).toMatchObject({ gp: 60, cp: 6000 })
  })
  it('level-1 SH stats: HP = initial HP + CON mod; AB and Fray Die from the class', () => {
    expect(startingClassStats(findClass('Cleric')!, 1)).toEqual({ maxHp: 7, attackBonus: 1, frayDie: '1d6' })
    expect(startingClassStats(findClass('Magic User')!, -1)).toMatchObject({ maxHp: 3, attackBonus: 0, frayDie: '1d4' })
  })
  it('builds a fresh level-1 character at full HP', () => {
    const c = buildNewCharacter({
      cls: findClass('Fighter')!,
      scores: { str: 16, dex: 12, con: 13, int: 9, wis: 10, cha: 8 },
      moneyCp: 9000,
      conMod: 1,
    })
    expect(c).toMatchObject({ characterClass: 'Fighter', xp: 0, moneyCp: 9000, currentHp: '9', armors: [], potions: [] })
    expect(c.scores.str).toBe(16)
  })
})

describe('starting spellbook (Magic User)', () => {
  const mu = findClass('Magic User')!
  it('picks 2 + INT mod first-level spells, at least 1; other classes none', () => {
    expect(startingSpellCount(mu, 0)).toBe(2)
    expect(startingSpellCount(mu, 3)).toBe(5)
    expect(startingSpellCount(mu, -1)).toBe(1)
    expect(startingSpellCount(mu, -3)).toBe(1)
    expect(startingSpellCount(findClass('Cleric'), 3)).toBe(0)
  })
  it('offers only first-level Magic-User spells', () => {
    const keys = startingSpellChoices(mu).map((s) => s.key)
    expect(keys).toContain('magic_missile')
    expect(keys).toContain('read_magic')
    expect(keys).not.toContain('invisibility')
    expect(startingSpellChoices(findClass('Fighter'))).toEqual([])
  })
  it('the new character gets the chosen spellbook', () => {
    const c = buildNewCharacter({
      cls: mu,
      scores: { str: 10, dex: 10, con: 10, int: 16, wis: 10, cha: 10 },
      moneyCp: 0,
      conMod: 0,
      spellbook: ['magic_missile', 'sleep'],
    })
    expect(c.spellbook).toEqual(['magic_missile', 'sleep'])
  })
})
