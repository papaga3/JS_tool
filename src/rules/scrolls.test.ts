import { describe, expect, it } from 'vitest'
import { findClass } from './classes'
import { scrollInfo } from './itemInfo'
import { hasScroll, learnScrollProblem, LEARN_SPELL_COST_CP, scrollName, scrollSpells, scrollWeightLb } from './scrolls'
import { findSpell } from './spells'

const mu = findClass('Magic User')!
const missile = findSpell('magic_missile')!

describe('scrolls', () => {
  it('every Magic User spell has a scroll; Cleric-only spells do not', () => {
    expect(hasScroll(missile)).toBe(true)
    expect(hasScroll(findSpell('cure_light_wounds')!)).toBe(false)
    expect(scrollSpells().every((s) => s.levels.magic_user_spell_list !== undefined)).toBe(true)
    expect(scrollName(missile)).toBe('Scroll of Magic Missile')
  })
  it('learning costs 100 gp', () => {
    expect(LEARN_SPELL_COST_CP).toBe(10000)
  })
  it('a Magic User can learn a spell of a level it can cast, not yet known, with the money', () => {
    const hero = { cls: mu, level: 1, spellbook: [] as string[], moneyCp: 10000 }
    expect(learnScrollProblem(missile, hero)).toBeNull()
    expect(learnScrollProblem(missile, { ...hero, moneyCp: 9999 })).toMatch(/100 gp/)
    expect(learnScrollProblem(missile, { ...hero, spellbook: ['magic_missile'] })).toMatch(/Already/)
    const level2 = findSpell('invisibility')!
    expect(learnScrollProblem(level2, hero)).toMatch(/up to level 1/)
    expect(learnScrollProblem(level2, { ...hero, level: 3 })).toBeNull()
  })
  it('other classes cannot learn from scrolls', () => {
    const hero = { level: 5, spellbook: [] as string[], moneyCp: 100000 }
    expect(learnScrollProblem(missile, { ...hero, cls: findClass('Cleric') })).toMatch(/spellbook/)
    expect(learnScrollProblem(missile, { ...hero, cls: undefined })).toMatch(/class/)
  })
  it('weighs 0.1 lb each; the info window says whether it can be learned', () => {
    expect(scrollWeightLb([{ id: 'a', key: 'magic_missile' }, { id: 'b', key: 'sleep' }])).toBe(0.2)
    expect(scrollInfo(missile, mu, null).title).toBe('Scroll of Magic Missile')
    expect(scrollInfo(missile, mu, 'Costs 100 gp').notes.at(-1)).toMatchObject({ warn: true })
  })
})
