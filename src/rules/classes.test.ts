import { describe, expect, it } from 'vitest'
import { isTokenPath } from './tokens'
import { CLASSES, computeTraitPoints, findClass, SPELL_LEVEL_COUNT, spellSlots } from './classes'

describe('spell slots (BFRPG class tables)', () => {
  it('every class has a 20-level table of 6 spell levels, or none', () => {
    for (const c of CLASSES) {
      if (!c.spell_slots.length) continue
      expect(c.spell_slots, c.class_name).toHaveLength(20)
      for (const row of c.spell_slots) expect(row).toHaveLength(SPELL_LEVEL_COUNT)
    }
  })
  it('a Cleric uses the Magic User table (user decision), so it casts from level 1', () => {
    const cleric = findClass('Cleric')!
    expect(cleric.spell_slots).toEqual(findClass('Magic User')!.spell_slots)
    expect(spellSlots(cleric, 1)).toEqual([1, 0, 0, 0, 0, 0])
  })
  it('a Magic-User gets one at level 1 and two first + one second at level 3', () => {
    const mu = findClass('Magic User')
    expect(spellSlots(mu, 1)).toEqual([1, 0, 0, 0, 0, 0])
    expect(spellSlots(mu, 3)).toEqual([2, 1, 0, 0, 0, 0])
    expect(spellSlots(mu, 20)).toEqual([6, 5, 5, 4, 4, 3])
  })
  it('non-casters and no class get zeros; levels past the table use its last row', () => {
    expect(spellSlots(findClass('Fighter'), 10)).toEqual([0, 0, 0, 0, 0, 0])
    expect(spellSlots(undefined, 5)).toEqual([0, 0, 0, 0, 0, 0])
    expect(spellSlots(findClass('Magic User'), 25)).toEqual(spellSlots(findClass('Magic User'), 20))
  })
})

describe('class tokens (battle map)', () => {
  it('every class has a token file under public/assets/', () => {
    const files = new Set(Object.keys(import.meta.glob('../../public/assets/dcss_tiles/monster/**/*.png')))
    for (const c of CLASSES) {
      expect(isTokenPath(c.token), c.class_name).toBe(true)
      expect(files.has(`../../public/assets/${c.token}`), c.token).toBe(true)
    }
  })
})

describe('trait points', () => {
  it('are 3 at level 1, +1 per level gained', () => {
    expect(computeTraitPoints(undefined)).toBe(3)
    expect(computeTraitPoints(undefined, 1)).toBe(3)
    expect(computeTraitPoints(undefined, 2)).toBe(4)
    expect(computeTraitPoints(undefined, 5)).toBe(7)
  })

  it('add the extra 3 for a class with extra_trait_point', () => {
    const cls = CLASSES.find((c) => c.special.includes('extra_trait_point'))
    expect(cls).toBeDefined()
    expect(computeTraitPoints(cls, 3)).toBe(8)
  })
})
