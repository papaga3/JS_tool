import { describe, expect, it } from 'vitest'
import {
  allSpells,
  castSpell,
  classSpellLevel,
  findSpell,
  formatSpellDuration,
  resolveSpell,
  rollSpellDuration,
  spellsOnList,
  type SpellEntry,
} from './spells'
import { findPotion } from './potions'
import { findClass } from './classes'
import type { Rng } from './dice'

/** RNG making successive dice come up as the given faces of an n-sided die. */
const faces = (sides: number, ...f: number[]): Rng => {
  let i = 0
  return () => (f[i++] - 1) / sides
}
const hero = (currentHp: number | null = 3, maxHp: number | null = 10) => ({ currentHp, maxHp })

describe('spell data', () => {
  it('has every BF spell (48 cleric, 69 magic-user, 105 in all) plus Misty Step (magic-user 2)', () => {
    expect(allSpells()).toHaveLength(106)
    expect(spellsOnList('cleric_spell_list')).toHaveLength(48)
    expect(spellsOnList('magic_user_spell_list')).toHaveLength(70)
    expect(findSpell('misty_step')!.levels).toEqual({ magic_user_spell_list: 2 })
  })
  it('has 8 cleric spells per level 1–6, and 12/12/12/12/10/10 magic-user spells (+ read magic, + misty step)', () => {
    for (let lvl = 1; lvl <= 6; lvl++) expect(spellsOnList('cleric_spell_list', lvl), `C${lvl}`).toHaveLength(8)
    expect([1, 2, 3, 4, 5, 6].map((l) => spellsOnList('magic_user_spell_list', l).length)).toEqual([13, 13, 12, 12, 10, 10])
  })
  it('spells shared by both lists keep their own level on each', () => {
    expect(findSpell('animate_dead')!.levels).toEqual({ cleric_spell_list: 4, magic_user_spell_list: 5 })
    expect(classSpellLevel(findSpell('hold_person')!, findClass('Cleric'))).toBe(2)
    expect(classSpellLevel(findSpell('hold_person')!, findClass('Magic User'))).toBe(3)
    expect(classSpellLevel(findSpell('fireball')!, findClass('Fighter'))).toBeNull()
  })
  it('spells and potions that do the same thing share the effect', () => {
    const effectOf = (k: string) => findSpell(k)!.effects.map((e) => e.key)
    const potionEffect = (k: string) => findPotion(k)!.effects.map((e) => e.key)
    expect(effectOf('clairvoyance')).toEqual(potionEffect('clairvoyance'))
    expect(effectOf('fly')).toEqual(potionEffect('flying'))
    expect(effectOf('invisibility')).toEqual(potionEffect('invisibility'))
    expect(effectOf('levitate')).toEqual(potionEffect('levitation'))
    expect(effectOf('mind_reading')).toEqual(potionEffect('mind_reading'))
    expect(effectOf('polymorph_self')).toEqual(potionEffect('polymorph_self'))
    expect(effectOf('haste')).toEqual(potionEffect('speed'))
    expect(effectOf('resist_cold')).toEqual(potionEffect('cold_resistance'))
    expect(effectOf('resist_fire')).toEqual(potionEffect('fire_resistance'))
    expect(effectOf('cure_light_wounds')).toEqual(potionEffect('healing'))
    expect(findSpell('neutralize_poison')!.reverse!.effects.map((e) => e.key)).toEqual(potionEffect('poison'))
  })
  it('rejects unknown lists, effects and durations', () => {
    const base: SpellEntry = {
      key: 'x', name: 'X', levels: { cleric_spell_list: 1 }, range: '0', target: 'self',
      duration: 'instantaneous', description: 'x',
    }
    expect(() => resolveSpell({ ...base, levels: { bard_list: 1 } })).toThrow(/unknown spell list/)
    expect(() => resolveSpell({ ...base, effects: ['nope'] })).toThrow(/unknown effect/)
    expect(() => resolveSpell({ ...base, duration: 'forever' as never })).toThrow(/unknown duration/)
    expect(() => resolveSpell({ ...base, duration: { unit: 'week' as never, base: 1 } })).toThrow(/unit/)
    expect(() => resolveSpell({ ...base, levels: { cleric_spell_list: 0 } })).toThrow(/1–9/)
  })
})

describe('spell durations', () => {
  it('formats like the book', () => {
    expect(findSpell('bless')!.durationText).toBe('1 minute/level')
    expect(findSpell('light')!.durationText).toBe('6 turns + 1/level')
    expect(findSpell('hold_person')!.durationText).toBe('2d8 turns')
    expect(findSpell('charm_animal')!.durationText).toBe('1d4 rounds + 1/level')
    expect(findSpell('speak_with_animals')!.durationText).toBe('1 turn/4 levels')
    expect(findSpell('cloudkill')!.durationText).toBe('6 rounds/level')
    expect(formatSpellDuration('permanent')).toBe('permanent')
  })
  it('computes per-level durations, at least 1', () => {
    expect(rollSpellDuration(findSpell('light')!.duration, 3).duration).toEqual({ amount: 9, unit: 'turn' })
    expect(rollSpellDuration(findSpell('speak_with_animals')!.duration, 2).duration).toEqual({ amount: 1, unit: 'turn' })
    expect(rollSpellDuration(findSpell('speak_with_animals')!.duration, 9).duration).toEqual({ amount: 2, unit: 'turn' })
  })
  it('rolls dice durations and logs them', () => {
    const d = rollSpellDuration(findSpell('charm_animal')!.duration, 3, faces(4, 2))
    expect(d.duration).toEqual({ amount: 5, unit: 'round' })
    expect(d.text).toBe('1d4 = 2 (2) + 3 (level) = 5 rounds')
  })
  it('keywords have no set end', () => {
    expect(rollSpellDuration('permanent', 5)).toEqual({ duration: null, roll: null, text: 'permanent' })
  })
})

describe('castSpell', () => {
  it('cure light wounds on self heals like the potion (SH table on the total)', () => {
    const r = castSpell(findSpell('cure_light_wounds')!, { onSelf: true, casterLevel: 1, hero: hero() }, faces(6, 5))
    expect(r).toMatchObject({ ok: true, onSelf: true, healing: { healed: 2, from: 3, to: 5 }, statuses: [] })
    expect(r.ok && r.log).toBe('Cure Light Wounds on self: 1d6+1 = 6 (5+1) → heals 2 HP (3 → 5)')
  })
  it('cure serious wounds adds 1 per caster level before the table lookup', () => {
    // 2d6 = 2+3 = 5, +4 (level 4) = 9 → 2 HP
    const r = castSpell(findSpell('cure_serious_wounds')!, { onSelf: true, casterLevel: 4, hero: hero() }, faces(6, 2, 3))
    expect(r.ok && r.healing?.healed).toBe(2)
    expect(r.ok && r.log).toMatch(/\+4 \(level\) = 9/)
  })
  it('healing yourself needs current HP filled in', () => {
    expect(castSpell(findSpell('cure_light_wounds')!, { onSelf: true, casterLevel: 1, hero: hero(null) })).toMatchObject({ ok: false })
  })
  it('heal restores all but 1d4 (through the damage table) and cures listed conditions', () => {
    const r = castSpell(findSpell('heal')!, { onSelf: true, casterLevel: 11, hero: hero(2, 30) }, faces(4, 3))
    expect(r.ok && r.healing).toMatchObject({ from: 2, to: 29 })
    const one = castSpell(findSpell('heal')!, { onSelf: true, casterLevel: 11, hero: hero(2, 30) }, faces(4, 1))
    expect(one.ok && one.healing).toMatchObject({ from: 2, to: 30 })
    expect(r.ok && r.removes).toEqual(['blinded', 'confused', 'diseased', 'feebleminded'])
  })
  it('healing someone else is rolled and described, not applied to the hero', () => {
    const r = castSpell(findSpell('cure_light_wounds')!, { onSelf: false, casterLevel: 1, hero: hero() }, faces(6, 5))
    expect(r).toMatchObject({ ok: true, onSelf: false, healing: null })
    expect(r.ok && r.log).toMatch(/the target heals 2 HP/)
  })
  it('lasting self spells become statuses with duration and caster level', () => {
    const r = castSpell(findSpell('bless')!, { casterLevel: 7, hero: hero() })
    expect(r.ok && r.statuses).toEqual([{ key: 'blessed', duration: { amount: 7, unit: 'minute' }, casterLevel: 7 }])
  })
  it('a fly spell on self applies the same status as the potion of flying', () => {
    const r = castSpell(findSpell('fly')!, { onSelf: true, casterLevel: 5, hero: hero() })
    expect(r.ok && r.statuses).toEqual([{ key: 'flying', duration: { amount: 5, unit: 'turn' }, casterLevel: 5 }])
  })
  it('spells on others describe the effect, its duration and the save for the DM', () => {
    const r = castSpell(findSpell('sleep')!, { casterLevel: 2, hero: hero() })
    expect(r.ok && r.statuses).toEqual([])
    expect(r.ok && r.log).toBe('Sleep: target asleep for 10 rounds')
    expect(r.ok && r.notes).toEqual([
      expect.stringMatching(/^asleep: /),
      'Save vs. Spells negates.',
    ])
  })
  it('spells with no state report their description', () => {
    const r = castSpell(findSpell('fireball')!, { casterLevel: 5, hero: hero() })
    expect(r.ok && r.notes[0]).toMatch(/1d6 damage per caster level/)
    expect(r.ok && r.notes[1]).toBe('Save vs. Spells for half.')
  })
  it('reverse forms: cause disease on a target, bane, and errors', () => {
    const cause = castSpell(findSpell('cure_disease')!, { reversed: true, casterLevel: 5, hero: hero() }, faces(10, 4))
    expect(cause.ok && cause.form.name).toBe('Cause Disease')
    expect(cause.ok && cause.log).toBe('Cause Disease: target diseased for 1d10 = 4 (4) = 4 days')
    expect(castSpell(findSpell('fireball')!, { reversed: true, casterLevel: 5, hero: hero() })).toMatchObject({ ok: false })
    expect(castSpell(findSpell('bless')!, { reversed: true, onSelf: true, casterLevel: 1, hero: hero() })).toMatchObject({ ok: false })
  })
  it('cures cast on self end the matching statuses', () => {
    const r = castSpell(findSpell('remove_curse')!, { onSelf: true, casterLevel: 5, hero: hero() })
    expect(r.ok && r.removes).toEqual(['cursed'])
  })
})
