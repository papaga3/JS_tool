import { describe, expect, it } from 'vitest'
import { attackBonusVariants } from './attack'
import { findClass } from './classes'
import {
  allTraits,
  classWithTraits,
  describeTraitBonuses,
  findTrait,
  resolveTrait,
  spentTraitPoints,
  totalTraitBonus,
  totalTraitRollBonus,
  traitAllowedFor,
  traitMoneyGrants,
  traitRollModifiers,
} from './traits'

describe('resolveTrait', () => {
  it('matches the class name loosely and keeps the exact class_name', () => {
    expect(resolveTrait({ key: 'a', name: 'a', class: 'cleric' }).class).toBe('Cleric')
    expect(resolveTrait({ key: 'a', name: 'a', class: 'magic_user' }).class).toBe('Magic User')
    expect(resolveTrait({ key: 'a', name: 'a' }).class).toBe('generic')
  })
  it('collects roll bonuses, stats and the damage cap', () => {
    const t = resolveTrait({
      key: 't',
      name: 't',
      class: 'generic',
      bonus: {
        per_level_bonus: [{ roll_bonus: { bonus_value: 1, roll_type: ['religion_roll', 'insight_roll'] } }, { capacity: 10 }],
        one_time_bonus: [{ max_weapon_damage: '1d8' }],
      },
    })
    expect(t.perLevel).toEqual({ stats: { capacity: 10 }, rolls: { religion_roll: 1, insight_roll: 1 }, maxWeaponDamage: null, money: null })
    expect(t.oneTime.maxWeaponDamage).toBe('1d8')
  })
  it('rejects bad data', () => {
    expect(() => resolveTrait({ key: 'x', name: 'x', class: 'bard' })).toThrow(/unknown class "bard"/)
    expect(() =>
      resolveTrait({ key: 'x', name: 'x', bonus: { per_level_bonus: [{ roll_bonus: { bonus_value: 1, roll_type: ['acrobatic_roll'] } }] } }),
    ).toThrow(/unknown roll type "acrobatic_roll"/)
    expect(() => resolveTrait({ key: 'x', name: 'x', bonus: { one_time_bonus: [{ max_weapon_damage: 'big' }] } })).toThrow(
      /max_weapon_damage/,
    )
    expect(() => resolveTrait({ key: 'x', name: 'x', bonus: { one_time_bonus: [{ capacity: '20' }] } })).toThrow(/number/)
  })
})

describe('traits from the data files', () => {
  it('has generic and Cleric background traits', () => {
    expect(findTrait('hard_laborer')?.class).toBe('generic')
    expect(allTraits().filter((t) => t.class === 'Cleric').length).toBeGreaterThan(0)
  })
  it('background traits are only for their class; no class restricts nothing', () => {
    const abbot = findTrait('abbot')!
    expect(traitAllowedFor(abbot, 'Cleric')).toBe(true)
    expect(traitAllowedFor(abbot, 'Fighter')).toBe(false)
    expect(traitAllowedFor(abbot, undefined)).toBe(true)
    expect(traitAllowedFor(findTrait('hard_laborer')!, 'Fighter')).toBe(true)
  })
  it('roll bonuses scale with level, stack across traits, and need the right class', () => {
    const taken = [
      { key: 'abbot', level: 2 },
      { key: 'inquisitor', level: 1 },
    ]
    expect(totalTraitRollBonus(taken, 'intimidation_roll', 'Cleric')).toBe(3)
    expect(totalTraitRollBonus(taken, 'religion_roll', 'Cleric')).toBe(2)
    expect(traitRollModifiers(taken, 'intimidation_roll', 'Cleric')).toEqual([
      { source: 'abbot', amount: 2 },
      { source: 'inquisitor', amount: 1 },
    ])
    expect(totalTraitRollBonus(taken, 'intimidation_roll', 'Fighter')).toBe(0)
    expect(describeTraitBonuses(findTrait('abbot')!, 2)).toBe('+2 religion roll, +2 intimidation roll')
  })
  it('Fighter background traits: trained archer +2 ranged, city guard +1 investigation and melee', () => {
    const taken = [
      { key: 'trained_archer', level: 2 },
      { key: 'city_guard', level: 1 },
    ]
    expect(totalTraitRollBonus(taken, 'range_attack_roll', 'Fighter')).toBe(4)
    expect(totalTraitRollBonus(taken, 'melee_attack_roll', 'Fighter')).toBe(1)
    expect(totalTraitRollBonus(taken, 'investigation_roll', 'Fighter')).toBe(1)
    expect(totalTraitRollBonus(taken, 'range_attack_roll', 'Cleric')).toBe(0)
  })
  it('stat bonuses also need the right class', () => {
    expect(totalTraitBonus([{ key: 'hard_laborer', level: 2 }], 'capacity', 'Thief')).toBe(40)
  })
  it('templar: +2 melee per level and a 1d8 damage cap for a Cleric', () => {
    const cleric = findClass('Cleric')!
    expect(cleric.max_weapon_damage).toBe('1d6')
    const taken = [{ key: 'templar', level: 1 }]
    expect(totalTraitRollBonus(taken, 'melee_attack_roll', 'Cleric')).toBe(2)
    expect(classWithTraits(cleric, taken)?.max_weapon_damage).toBe('1d8')
    expect(classWithTraits(cleric, [])).toBe(cleric)
    expect(describeTraitBonuses(findTrait('templar')!, 1)).toBe('+2 melee attack roll, weapon damage up to 1d8')
  })
  it('a background trait of another class does nothing', () => {
    const fighter = findClass('Fighter')!
    expect(classWithTraits(fighter, [{ key: 'templar', level: 1 }])).toBe(fighter)
    const mu = findClass('Magic User')!
    expect(classWithTraits(mu, [{ key: 'templar', level: 1 }])?.max_weapon_damage).toBe(mu.max_weapon_damage)
  })
})

describe('one-time money (historian)', () => {
  const four = () => 0.99 // a d4 rolls 4
  it('describes and validates the money bonus', () => {
    expect(describeTraitBonuses(findTrait('historian')!, 1)).toBe(
      '+2 history roll, once: 1d4 × 10 gp (sold an antique item)',
    )
    expect(() => resolveTrait({ key: 'x', name: 'x', bonus: { per_level_bonus: [{ money: { dice: '1d4' } }] } })).toThrow(
      /one_time_bonus/,
    )
    expect(() => resolveTrait({ key: 'x', name: 'x', bonus: { one_time_bonus: [{ money: { dice: 'lots' } }] } })).toThrow(
      /dice/,
    )
  })
  it('pays 1d4 × 10 gp when the trait is newly added, once per character', () => {
    const grants = traitMoneyGrants([], [{ key: 'historian', level: 1 }], [], four)
    expect(grants).toHaveLength(1)
    expect(grants[0]).toMatchObject({ key: 'historian', cp: 4000 })
    expect(grants[0].log).toMatch(/rolled 4 = 4 → \+40 gp/)
    // already taken (raising its level), already paid, or a trait with no money: nothing
    expect(traitMoneyGrants([{ key: 'historian', level: 1 }], [{ key: 'historian', level: 2 }], [], four)).toEqual([])
    expect(traitMoneyGrants([], [{ key: 'historian', level: 1 }], ['historian'], four)).toEqual([])
    expect(traitMoneyGrants([], [{ key: 'academic', level: 1 }], [], four)).toEqual([])
  })
})

describe('trait points', () => {
  it('each trait level costs 1 point: adding = 1, raising = +1 more, lowering/removing refunds', () => {
    expect(spentTraitPoints([])).toBe(0)
    expect(spentTraitPoints([{ key: 'bandit', level: 1 }])).toBe(1)
    expect(spentTraitPoints([{ key: 'bandit', level: 2 }])).toBe(2)
    expect(spentTraitPoints([{ key: 'bandit', level: 2 }, { key: 'noble', level: 1 }])).toBe(3)
  })
})

describe('attackBonusVariants', () => {
  it('groups kinds with the same total and skips kinds with no extra', () => {
    expect(attackBonusVariants(1, { melee: 2, thrown: 0, ranged: 0 })).toBe('+3 melee')
    expect(attackBonusVariants(1, { melee: 2, thrown: 2, ranged: 1 })).toBe('+3 melee/thrown, +2 ranged')
    expect(attackBonusVariants(1, { melee: 0, thrown: 0, ranged: 0 })).toBe('')
  })
})
