import { describe, expect, it } from 'vitest'
import { activeEffectBonuses, effectStatValues } from './effects'
import { EFFECTS, findEffect } from '../game/player'
import { findRoll, DIFFICULTIES } from './rolls'

const mech = (key: string) => findEffect(key)!.effect
const fighter = (level: number) => ({ className: 'Fighter', level })

describe('effect data', () => {
  it('every drinker save names a roll that exists', () => {
    for (const e of EFFECTS) {
      const save = e.effect?.save
      if (save?.who === 'drinker') expect(findRoll(save.roll ?? ''), e.key).toBeDefined()
    }
  })
  it('control potions, poison and cursed effects have a Hard (DC 13) 2d8 save', () => {
    for (const k of ['control_human', 'control_undead', 'poison', 'deluded']) {
      expect(mech(k)?.save?.dc, k).toBe(DIFFICULTIES.hard)
    }
  })
})

describe('effectStatValues', () => {
  it('giant strength and growth: +5 melee/thrown attack and damage', () => {
    for (const k of ['giant_strength', 'growth']) {
      expect(effectStatValues(mech(k), fighter(1))).toMatchObject({ meleeAttack: 5, meleeDamage: 5 })
    }
  })
  it('invulnerability: +2 AC', () => {
    expect(effectStatValues(mech('invulnerable'), fighter(1)).bonusAc).toBe(2)
  })
  it('heroism follows the Fighter level table; others get +1 attack only', () => {
    const h = mech('heroism')
    expect(effectStatValues(h, fighter(2))).toMatchObject({ attack: 3, tempHitDice: 3 })
    expect(effectStatValues(h, fighter(5))).toMatchObject({ attack: 2, tempHitDice: 2 })
    expect(effectStatValues(h, fighter(7))).toMatchObject({ attack: 1, tempHitDice: 1 })
    expect(effectStatValues(h, fighter(8))).toMatchObject({ attack: 1, tempHitDice: 0 })
    expect(effectStatValues(h, { className: 'Thief', level: 1 })).toMatchObject({ attack: 1, tempHitDice: 0 })
  })
})

describe('activeEffectBonuses', () => {
  it('the same stat does not stack: the highest counts, with its source', () => {
    const b = activeEffectBonuses(
      [
        { name: 'giant strength', mechanics: mech('giant_strength') },
        { name: 'growth', mechanics: mech('growth') },
        { name: 'invulnerable', mechanics: mech('invulnerable') },
        { name: 'invulnerable', mechanics: mech('invulnerable') },
      ],
      fighter(1),
    )
    expect(b.meleeDamage).toEqual({ amount: 5, source: 'giant strength' })
    expect(b.bonusAc.amount).toBe(2)
    expect(b.attack.amount).toBe(0)
  })
})

describe('caster level and penalties', () => {
  it('bless gives +1 attack, +2 from caster level 7', () => {
    const b = mech('blessed')
    expect(effectStatValues(b, fighter(1), 6).attack).toBe(1)
    expect(effectStatValues(b, fighter(1), 7).attack).toBe(2)
    expect(effectStatValues(b, fighter(9)).attack).toBe(2) // defaults to the hero's level
  })
  it('the best bonus and the worst penalty to a stat combine; penalties do not stack', () => {
    const b = activeEffectBonuses(
      [
        { name: 'blessed', mechanics: mech('blessed'), casterLevel: 1 },
        { name: 'baned', mechanics: mech('baned'), casterLevel: 1 },
        { name: 'blinded', mechanics: mech('blinded') },
        { name: 'blinded', mechanics: mech('blinded') },
        { name: 'shielded', mechanics: mech('shielded') },
      ],
      fighter(1),
    )
    expect(b.attack).toEqual({ amount: 1 - 4, source: 'blessed, blinded' })
    expect(b.bonusAc).toEqual({ amount: 3 - 4, source: 'shielded, blinded' })
  })
})
