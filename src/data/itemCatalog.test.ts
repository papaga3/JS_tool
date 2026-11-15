import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildItemCatalog, loadItemCatalog } from './itemCatalog'
import { getItemCatalog } from './catalogRegistry'
import { createJsonItemSource, type ItemSource, type RawItemData } from './itemSource'
import { findWeapon } from '../rules/weapons'

const emptyRaw = (): RawItemData => ({
  meleeWeaponTypes: [],
  rangedWeaponTypes: [],
  weapons: [],
  armorTypes: [],
  armors: [],
  specialists: [],
  services: [],
  gear: [],
  potions: [],
  traits: [],
  spells: [],
  monsters: [],
  monsterSpawns: [],
  terrains: [],
  food: [],
})

const melee = { key: 'blade', name: 'Blade', cost: 100, damage: '1d6', atk: 0, weight: 2,
  isLight: true, isThrowable: false, throwRange: 0, enchantment: 0, special: [] }

describe('buildItemCatalog', () => {
  afterEach(() => vi.restoreAllMocks())

  it('resolves weapons against their types and indexes them', () => {
    const catalog = buildItemCatalog({
      ...emptyRaw(),
      meleeWeaponTypes: [melee],
      weapons: [{ key: 'knife', name: 'knife', type: 'blade', damage: '1d4' }],
    })
    expect(catalog.weaponIndex.get('knife')).toMatchObject({
      typeName: 'Blade',
      category: 'melee',
      damage: '1d4',
      cost: 100,
      attack_roll_stat: ['strength'],
    })
  })

  it('skips entries with an unknown type, with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const catalog = buildItemCatalog({
      ...emptyRaw(),
      weapons: [{ key: 'ghost', name: 'ghost', type: 'nope' }],
    })
    expect(catalog.weapons).toEqual([])
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"ghost"'))
  })

  it('rejects a weapon type that is both melee and ranged', () => {
    expect(() =>
      buildItemCatalog({ ...emptyRaw(), meleeWeaponTypes: [melee], rangedWeaponTypes: [melee] }),
    ).toThrow(/both melee and ranged/)
  })
})

describe('loadItemCatalog', () => {
  it('uses whatever ItemSource it is given (e.g. a future database)', async () => {
    const fake: ItemSource = {
      load: async () => ({
        ...emptyRaw(),
        meleeWeaponTypes: [melee],
        weapons: [{ key: 'db_sword', name: 'db sword', type: 'blade' }],
      }),
    }
    const real = getItemCatalog()
    try {
      await loadItemCatalog(fake)
      expect(findWeapon('db_sword')?.name).toBe('db sword')
      expect(findWeapon('javelin')).toBeUndefined()
    } finally {
      // Restore the real catalog for other tests.
      await loadItemCatalog(createJsonItemSource())
      expect(getItemCatalog().weapons.length).toBe(real.weapons.length)
    }
  })
})
