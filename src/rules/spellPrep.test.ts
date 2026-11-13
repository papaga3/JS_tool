import { describe, expect, it } from 'vitest'
import { findClass, spellSlots } from './classes'
import {
  castChoices,
  emptySpellPrep,
  finishPreparing,
  highestSpellLevel,
  markSpellCast,
  preparableSpells,
  prepareSpell,
  slotsByLevel,
  startNewDay,
} from './spellPrep'
import { findSpell } from './spells'

const cleric = findClass('Cleric')!
const mu = findClass('Magic User')!

describe('slot table', () => {
  it('Cleric shares the Magic User table: L1 one 1st, L2 two 1st, L3 two 1st + one 2nd', () => {
    expect(cleric.spell_slots).toEqual(mu.spell_slots)
    expect(spellSlots(cleric, 1)).toEqual([1, 0, 0, 0, 0, 0])
    expect(spellSlots(cleric, 2)).toEqual([2, 0, 0, 0, 0, 0])
    expect(spellSlots(cleric, 3)).toEqual([2, 1, 0, 0, 0, 0])
    expect(highestSpellLevel(spellSlots(cleric, 3))).toBe(2)
  })
})

describe('preparableSpells', () => {
  it('a Cleric knows every Cleric spell up to the highest level it has slots for', () => {
    const l1 = preparableSpells(cleric, spellSlots(cleric, 1))
    expect(l1.map((g) => g.level)).toEqual([1])
    expect(l1[0].spells.map((s) => s.key)).toContain('cure_light_wounds')
    const l3 = preparableSpells(cleric, spellSlots(cleric, 3))
    expect(l3.map((g) => g.level)).toEqual([1, 2])
    expect(l3[1].spells.length).toBeGreaterThan(0)
    expect(l3.flatMap((g) => g.spells).every((s) => s.levels.cleric_spell_list !== undefined)).toBe(true)
  })
  it('a Magic User prepares only spells in its spellbook; non-casters get nothing', () => {
    const day = spellSlots(mu, 3)
    expect(preparableSpells(mu, day).flatMap((g) => g.spells)).toEqual([])
    const book = preparableSpells(mu, day, ['magic_missile', 'cure_light_wounds'])
    expect(book.flatMap((g) => g.spells).map((s) => s.key)).toEqual(['magic_missile'])
    expect(prepareSpell(emptySpellPrep(), mu, day, 1, 0, 'magic_missile').slots).toEqual([])
    expect(slotsByLevel(prepareSpell(emptySpellPrep(), mu, day, 1, 0, 'magic_missile', ['magic_missile']), day)[0][0].key).toBe(
      'magic_missile',
    )
    expect(preparableSpells(findClass('Fighter'), [0, 0, 0, 0, 0, 0])).toEqual([])
  })
})

describe('preparing and casting', () => {
  const day = spellSlots(cleric, 2) // two 1st-level slots
  it('fills slots while preparing; the same spell may fill several', () => {
    let p = emptySpellPrep()
    p = prepareSpell(p, cleric, day, 1, 0, 'cure_light_wounds')
    p = prepareSpell(p, cleric, day, 1, 1, 'cure_light_wounds')
    expect(slotsByLevel(p, day)[0]).toEqual([
      { key: 'cure_light_wounds', used: false },
      { key: 'cure_light_wounds', used: false },
    ])
  })
  it('rejects spells of the wrong level or list, bad slots, and changes after preparing', () => {
    const p = emptySpellPrep()
    expect(prepareSpell(p, cleric, day, 1, 0, 'bless')).toBe(p) // a 2nd-level spell
    expect(prepareSpell(p, cleric, day, 1, 0, 'magic_missile')).toBe(p) // Magic User only
    expect(prepareSpell(p, cleric, day, 1, 2, 'cure_light_wounds')).toBe(p) // only 2 slots
    const locked = finishPreparing(p)
    expect(prepareSpell(locked, cleric, day, 1, 0, 'cure_light_wounds')).toBe(locked)
  })
  it('casting uses the slot and ends preparing; a new day readies it and keeps the spell', () => {
    let p = prepareSpell(emptySpellPrep(), cleric, day, 1, 0, 'cure_light_wounds')
    p = markSpellCast(p, day, 1, 0)
    expect(p.preparing).toBe(false)
    expect(slotsByLevel(p, day)[0][0]).toEqual({ key: 'cure_light_wounds', used: true })
    expect(markSpellCast(p, day, 1, 0)).toBe(p) // already cast
    expect(markSpellCast(p, day, 1, 1)).toBe(p) // empty
    const next = startNewDay(p)
    expect(next.preparing).toBe(true)
    expect(slotsByLevel(next, day)[0][0]).toEqual({ key: 'cure_light_wounds', used: false })
  })
  it('sizes slots to the day: missing ones are empty, extra ones hidden; damaged data is cleaned', () => {
    const p = { preparing: false, slots: [[{ key: 'light', used: true }, 'junk', { key: 'x' }]] }
    expect(slotsByLevel(p as never, [2, 1, 0, 0, 0, 0])).toEqual([
      [{ key: 'light', used: true }, { key: null, used: false }],
      [{ key: null, used: false }],
      [], [], [], [],
    ])
  })
})

describe('castChoices', () => {
  it('reversible spells offer the reverse form; "any" targets offer self or another', () => {
    const labels = castChoices(findSpell('cure_light_wounds')!).map((c) => [c.label, c.reversed, c.onSelf])
    expect(labels).toContainEqual(['Cure Light Wounds on self', false, true])
    expect(labels.some(([, reversed]) => reversed)).toBe(true)
    expect(castChoices(findSpell('detect_magic')!).every((c) => !c.reversed)).toBe(true)
  })
})
