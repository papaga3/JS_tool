import { describe, expect, it } from 'vitest'
import { mergeDataFiles } from './dataFiles'
import { allWeaponTypes, allWeapons } from './weapons'
import { allArmorTypes, allArmors } from './armor'
import { allSpecialists } from './specialists'
import { allTraits, findTrait } from './traits'

describe('mergeDataFiles', () => {
  it('concatenates files in path order', () => {
    const merged = mergeDataFiles(
      { '../b.json': [{ key: 'b1' }], '../a.json': [{ key: 'a1' }, { key: 'a2' }] },
      'test',
    )
    expect(merged.map((e) => e.key)).toEqual(['a1', 'a2', 'b1'])
  })
  it('rejects duplicate keys, naming both files', () => {
    expect(() =>
      mergeDataFiles({ '../a.json': [{ key: 'x' }], '../b.json': [{ key: 'x' }] }, 'test'),
    ).toThrow(/"x" is in both a\.json and b\.json/)
  })
  it('rejects non-arrays and entries without a key', () => {
    expect(() => mergeDataFiles({ '../a.json': {} }, 'test')).toThrow(/JSON array/)
    expect(() => mergeDataFiles({ '../a.json': [{ name: 'x' }] }, 'test')).toThrow(/no "key"/)
  })
})

describe('item folders load', () => {
  it('finds the data in each folder', () => {
    expect(allWeaponTypes().filter((t) => t.category === 'melee').length).toBeGreaterThan(0)
    expect(allWeaponTypes().filter((t) => t.category === 'ranged').length).toBeGreaterThan(0)
    expect(allWeapons().some((w) => w.key === 'javelin')).toBe(true)
    expect(allArmorTypes().length).toBeGreaterThan(0)
    expect(allArmors().some((a) => a.key === 'chain_mail' || a.name === 'chain mail')).toBe(true)
    expect(allSpecialists().some((s) => s.key === 'porter')).toBe(true)
  })
  it('loads traits from traits/*.json through the same source', () => {
    expect(allTraits().length).toBeGreaterThan(0)
    const first = allTraits()[0]
    expect(findTrait(first.key)).toBe(first)
  })
})
