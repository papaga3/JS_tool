import { describe, expect, it } from 'vitest'
import { addDamageBonus, capWeaponDamage, weaponDamage } from './damage'

describe('addDamageBonus', () => {
  it('adds or merges a flat bonus', () => {
    expect(addDamageBonus('1d8', 1)).toBe('1d8+1')
    expect(addDamageBonus('1d6+1', 2)).toBe('1d6+3')
    expect(addDamageBonus('1d6+1', -1)).toBe('1d6')
    expect(addDamageBonus('1d6', -2)).toBe('1d6-2')
    expect(addDamageBonus('1d8', 0)).toBe('1d8')
  })
})

describe('capWeaponDamage', () => {
  it('replaces dice above the cap', () => {
    expect(capWeaponDamage('1d8', '1d4')).toEqual({ damage: '1d4', capped: true })
    expect(capWeaponDamage('1d6+1', '1d6')).toEqual({ damage: '1d6', capped: true })
    expect(capWeaponDamage('1d4', '1d4')).toEqual({ damage: '1d4', capped: false })
    expect(capWeaponDamage('1d10', 'none')).toEqual({ damage: '1d10', capped: false })
  })
})

describe('weaponDamage', () => {
  it('adds the enchantment, after the class cap', () => {
    expect(weaponDamage('1d8', 1, 'none')).toEqual({ damage: '1d8+1', capped: false })
    expect(weaponDamage('1d8', 1, '1d4')).toEqual({ damage: '1d4+1', capped: true })
    expect(weaponDamage('1d4', 2, '1d4')).toEqual({ damage: '1d4+2', capped: false })
  })
})
