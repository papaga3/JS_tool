import { describe, expect, it } from 'vitest'
import {
  ROLLS,
  combineModes,
  describeRoll,
  findRoll,
  heroRollModifiers,
  resolveRoll,
  resolveRollType,
  rollAbility,
  rollStatModifier,
  DIFFICULTIES,
  difficultyName,
  type AbilityScores,
  type RollDefinition,
} from './rolls'
import type { Rng } from './dice'

/** An RNG that makes successive d20s come up as the given faces. */
const d20s = (...faces: number[]): Rng => {
  let i = 0
  return () => (faces[i++] - 1) / 20
}

const scores = (s: Partial<AbilityScores>): AbilityScores => ({
  str: null, dex: null, con: null, int: null, wis: null, cha: null, ...s,
})

const athletics = findRoll('athletics_roll') as RollDefinition
const melee = findRoll('melee_attack_roll') as RollDefinition

describe('roll data', () => {
  it('maps every roll to an ability', () => {
    for (const r of ROLLS) expect(rollAbility(r)).toMatch(/^(str|dex|con|int|wis|cha)$/)
    expect(rollAbility(athletics)).toBe('str')
  })
})

/** An RNG that makes successive d8s come up as the given faces. */
const d8s = (...faces: number[]): Rng => {
  let i = 0
  return () => (faces[i++] - 1) / 8
}

describe('roll dice', () => {
  it('checks default to 2d8, attack rolls to d20; all current skills and saves are 2d8', () => {
    for (const r of ROLLS) expect(r.dice, r.key).toBe(r.attack ? '1d20' : '2d8')
    expect(resolveRollType({ key: 'k', name: 'k', stat: 'wisdom' }).dice).toBe('2d8')
    expect(resolveRollType({ key: 'k', name: 'k', stat: 'wisdom', dice: '1d20' }).dice).toBe('1d20')
    expect(() => resolveRollType({ key: 'k', name: 'k', stat: 'strength', attack: true, dice: '2d8' })).toThrow(/1d20/)
    expect(() => resolveRollType({ key: 'k', name: 'k', stat: 'luck' })).toThrow(/unknown stat/)
  })
})

describe('resolveRoll', () => {
  it('adds the dice and modifiers and compares with the DC (meeting it succeeds)', () => {
    const r = resolveRoll({
      roll: athletics,
      modifiers: [...heroRollModifiers(athletics, scores({ str: 16 })), { source: 'porter', amount: 1 }],
      dc: DIFFICULTIES.hard,
      rng: d8s(4, 6),
    })
    expect(r).toMatchObject({ throws: [[4, 6]], natural: 10, total: 13, success: true })
  })

  it('fails below the DC and has no pass/fail without one', () => {
    expect(resolveRoll({ roll: athletics, modifiers: [], dc: 13, rng: d8s(6, 6) }).success).toBe(false)
    expect(resolveRoll({ roll: athletics, modifiers: [], rng: d8s(6, 6) }).success).toBeUndefined()
  })

  it('advantage rolls the dice twice and keeps the higher total; disadvantage the lower', () => {
    const wisSave = findRoll('wisdom_save') as RollDefinition
    expect(resolveRoll({ roll: athletics, modifiers: [], mode: 'advantage', rng: d8s(1, 2, 8, 7) }).natural).toBe(15)
    expect(resolveRoll({ roll: athletics, modifiers: [], mode: 'disadvantage', rng: d8s(1, 2, 8, 7) }).natural).toBe(3)
    const r = resolveRoll({ roll: wisSave, modifiers: [], mode: 'advantage', rng: d8s(1, 2, 8, 7) })
    expect(describeRoll(r)).toBe('wisdom save: 2d8 advantage (1+2 = 3, 8+7 = 15 → 15) = 15')
  })

  it('ability checks have no automatic success or failure', () => {
    expect(resolveRoll({ roll: athletics, modifiers: [], dc: 17, rng: d8s(8, 8) }).success).toBe(false)
    const low = resolveRoll({ roll: athletics, modifiers: [{ source: 'x', amount: 10 }], dc: 9, rng: d8s(1, 1) })
    expect(low).toMatchObject({ success: true, fumble: false, critical: false })
  })

  it('attack rolls: natural 20 always hits, natural 1 always misses', () => {
    const crit = resolveRoll({ roll: melee, modifiers: [], dc: 30, rng: d20s(20) })
    expect(crit).toMatchObject({ success: true, critical: true })
    const miss = resolveRoll({ roll: melee, modifiers: [{ source: 'x', amount: 20 }], dc: 5, rng: d20s(1) })
    expect(miss).toMatchObject({ success: false, fumble: true })
    expect(describeRoll(crit)).toBe('melee attack roll: d20 (20) = 20 vs AC 30: natural 20, critical hit')
  })

  it('attack rolls include the attack bonus', () => {
    expect(heroRollModifiers(melee, scores({ str: 13 }), 3)).toEqual([
      { source: 'strength', amount: 1 },
      { source: 'attack bonus', amount: 3 },
    ])
    expect(heroRollModifiers(athletics, scores({ str: 13 }), 3)).toEqual([{ source: 'strength', amount: 1 }])
  })

  it('writes an auditable log line, naming the difficulty', () => {
    const r = resolveRoll({
      roll: findRoll('wisdom_save') as RollDefinition,
      modifiers: [{ source: 'wisdom', amount: 1 }, { source: 'guide', amount: 0 }],
      dc: DIFFICULTIES.hard,
      rng: d8s(3, 6),
    })
    expect(describeRoll(r)).toBe('wisdom save: 2d8 (3+6 = 9) +1 wisdom = 10 vs DC 13 (Hard): failure')
  })
})

describe('difficulty scale', () => {
  it('Simple 9, Average 11, Hard 13, Extreme 15, Heroic 17', () => {
    expect(DIFFICULTIES).toEqual({ simple: 9, average: 11, hard: 13, extreme: 15, heroic: 17 })
    expect(difficultyName(9)).toBe('Simple')
    expect(difficultyName(12)).toBeNull()
  })
})

describe('rollStatModifier', () => {
  it('uses the Scarlet Heroes table; a missing score is +0', () => {
    expect(rollStatModifier(scores({ str: 18 }), 'strength')).toBe(3)
    expect(rollStatModifier(scores({ dex: 5 }), 'dexterity')).toBe(-2)
    expect(rollStatModifier(scores({}), 'charisma')).toBe(0)
  })
})

describe('combineModes', () => {
  it('cancels advantage and disadvantage', () => {
    expect(combineModes(true, true)).toBe('normal')
    expect(combineModes(true, false)).toBe('advantage')
    expect(combineModes(false, true)).toBe('disadvantage')
  })
})
