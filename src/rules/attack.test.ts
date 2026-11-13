import { describe, expect, it } from 'vitest'
import { bestAttackStat, weaponAttackModifiers } from './attack'
import { resolveWeapon, type ResolvedWeapon } from './weapons'
import type { AbilityScores } from './rolls'

const scores = (s: Partial<AbilityScores>): AbilityScores => ({
  str: null, dex: null, con: null, int: null, wis: null, cha: null, ...s,
})
const weapon = (key: string, type: string, extra: object = {}) =>
  resolveWeapon({ key, name: key, type, ...extra }) as ResolvedWeapon

describe('resolveWeapon attack stats', () => {
  it('inherits the type list, and weapons may override it', () => {
    expect(weapon('sword', 'one_handed').attack_roll_stat).toEqual(['strength'])
    expect(weapon('knife', 'light_weapon').attack_roll_stat).toEqual(['strength', 'dexterity'])
    expect(
      weapon('cursed_rapier', 'light_weapon', {
        attack_roll_stat: ['strength', 'dexterity', 'charisma'],
      }).attack_roll_stat,
    ).toHaveLength(3)
  })
  it('unarmed uses strength', () => {
    expect(weapon('fist', 'unarmed').attack_roll_stat).toEqual(['strength'])
  })
  it('defaults by category when the data has none', () => {
    expect(weapon('x', 'one_handed', { attack_roll_stat: [] }).attack_roll_stat).toEqual(['strength'])
    expect(weapon('y', 'bow', { attack_roll_stat: [] }).attack_roll_stat).toEqual(['dexterity'])
  })
  it('rejects unknown stats', () => {
    expect(() => weapon('x', 'one_handed', { attack_roll_stat: ['luck'] })).toThrow(/luck/)
  })
})

describe('bestAttackStat', () => {
  it('uses the stat with the higher modifier', () => {
    expect(bestAttackStat(['strength', 'dexterity'], scores({ str: 10, dex: 16 }))).toEqual({
      stat: 'dexterity',
      modifier: 2,
    })
    expect(bestAttackStat(['strength', 'dexterity'], scores({ str: 18, dex: 16 })).stat).toBe('strength')
  })
  it('ties go to the first listed stat', () => {
    expect(bestAttackStat(['strength', 'dexterity'], scores({ str: 13, dex: 14 })).stat).toBe('strength')
  })
  it('handles three stats', () => {
    const s = scores({ str: 9, dex: 13, cha: 18 })
    expect(bestAttackStat(['strength', 'dexterity', 'charisma'], s)).toEqual({ stat: 'charisma', modifier: 3 })
  })
})

describe('weaponAttackModifiers', () => {
  it('melee: best stat + attack bonus + weapon atk, as a melee attack roll', () => {
    const r = weaponAttackModifiers(weapon('knife', 'light_weapon', { atk: 1 }), scores({ str: 8, dex: 13 }), 2)
    expect(r.roll.key).toBe('melee_attack_roll')
    expect(r.modifiers).toEqual([
      { source: 'dexterity', amount: 1 },
      { source: 'attack bonus', amount: 2 },
      { source: 'knife', amount: 1 },
    ])
  })
  it('ranged weapons and thrown melee weapons use the ranged attack roll', () => {
    expect(weaponAttackModifiers(weapon('bow', 'bow'), scores({}), 0).roll.key).toBe('range_attack_roll')
    expect(
      weaponAttackModifiers(weapon('javelin', 'light_weapon'), scores({}), 0, { thrown: true }).roll.key,
    ).toBe('range_attack_roll')
  })
})

describe('enchantment', () => {
  it('adds to the weapon attack modifier', () => {
    const sword = weapon('sword', 'one_handed', { atk: 1, enchantment: 2 })
    expect(weaponAttackModifiers(sword, scores({}), 0).modifiers[2]).toEqual({ source: 'sword', amount: 3 })
  })
})
