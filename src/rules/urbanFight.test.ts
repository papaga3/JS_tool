import { describe, expect, it } from 'vitest'
import {
  clampFightDifficulty,
  describeFight,
  findFight,
  foeMonster,
  generateUrbanFight,
  resolveUrbanFightData,
  rollFoeSpells,
  type FightEntry,
  type FoeEntry,
} from './urbanFight'
import { urbanFightData } from '../data/urbanData'
import type { Rng } from './dice'
import { findClass, spellSlots } from './classes'
import { spellsOnList } from './spells'

/** An RNG that makes rollDie produce the given faces: each entry is [face, sides]. */
function dice(...faces: [number, number][]): Rng {
  let i = 0
  return () => {
    if (i >= faces.length) throw new Error('ran out of scripted dice')
    const [face, sides] = faces[i++]
    return (face - 0.5) / sides
  }
}

const data = urbanFightData()
const foe = (key: string) => data.foes.get(key)!

describe('urban fight data', () => {
  it('covers 1–11, one row each', () => {
    for (let d = 1; d <= 11; d++) expect(findFight(data, d)).toBeDefined()
    expect(findFight(data, 2).key).toBe('rabble')
    expect(findFight(data, 3).key).toBe('rabble')
  })

  it('uses 11 above 11 (and 1 below 1)', () => {
    expect(clampFightDifficulty(14)).toBe(11)
    expect(findFight(data, 14).key).toBe('elite_slayer')
    expect(clampFightDifficulty(0)).toBe(1)
  })

  it('describes a row, with or without T filled in', () => {
    const row = findFight(data, 4)
    expect(describeFight(data, row)).toBe('1d4+T Rabble and 1 Veteran')
    expect(describeFight(data, row, 3)).toBe('1d4+3 Rabble and 1 Veteran')
  })

  it('rejects gaps, overlaps and unknown foes', () => {
    const foes: FoeEntry[] = [foe('vermin')]
    const row = (key: string, min: number, max: number, f = 'vermin'): FightEntry => ({ key, min, max, foes: [{ foe: f, count: 1 }] })
    expect(() => resolveUrbanFightData(foes, [row('a', 1, 10)])).toThrow(/11–11 have no row/)
    expect(() => resolveUrbanFightData(foes, [row('a', 1, 5), row('b', 7, 11)])).toThrow(/6 is missing/)
    expect(() => resolveUrbanFightData(foes, [row('a', 1, 5), row('b', 5, 11)])).toThrow(/covered twice/)
    expect(() => resolveUrbanFightData(foes, [row('a', 1, 11, 'dragon')])).toThrow(/unknown foe "dragon"/)
  })

  it('rejects a T die size in foe stats', () => {
    expect(() => resolveUrbanFightData([{ ...foe('vermin'), hit_dice: '1dT' }], [])).toThrow(/hit_dice/)
  })
})

describe('foe stats at a threat level', () => {
  it('scales HD and attack bonus with T', () => {
    const brute = foeMonster(foe('brute'), 4)
    expect(brute.hp).toBe(6)
    expect(brute.armorClass).toBe(14)
    expect(brute.attacks[0].bonus).toBe(6)
    expect(brute.attacks[0].damage).toEqual(['1d10'])
    expect(brute.morale).toBe(10)
    expect(brute.skillBonus).toBe(2)
    expect(brute.movement).toBe("20'")
  })

  it('a swarm has 2T HD', () => {
    expect(foeMonster(foe('swarm'), 3).hp).toBe(6)
  })

  it('the elite slayer deals 1d8+2', () => {
    const m = foeMonster(foe('elite_slayer'), 2)
    expect(m.hp).toBe(5)
    expect(m.attacks[0].bonus).toBe(6)
    expect(m.attacks[0].damage).toEqual(['1d8+2'])
  })

  it('fixed stats ignore T', () => {
    const v = foeMonster(foe('veteran'), 7)
    expect(v.hp).toBe(2)
    expect(v.attacks[0].bonus).toBe(2)
  })
})

describe('generateUrbanFight', () => {
  it('rolls each count with T and spawns the foes', () => {
    // Difficulty 4 at T 3: 1d4 (2) + 3 = 5 rabble (5 treasure d100 rolls), then 1 veteran (1 treasure roll).
    const rng = dice([2, 4], ...Array<[number, number]>(5).fill([100, 100]), [100, 100])
    const fight = generateUrbanFight(data, 4, 3, 1, [], rng)
    expect(fight.groups.map((g) => [g.foe.key, g.monsters.length])).toEqual([
      ['rabble', 5],
      ['veteran', 1],
    ])
    expect(fight.groups[0].log[0]).toBe('Rabble: 1d4+T (2+3) = 5')
    expect(fight.groups[0].monsters.every((m) => m.treasure === null)).toBe(true)
  })

  it('a difficulty above 11 uses the 11 row', () => {
    const fight = generateUrbanFight(data, 13, 2, 1, [], dice([100, 100]))
    expect(fight.row).toBe(11)
    expect(fight.groups[0].monsters[0].name).toBe('Elite Slayer')
    expect(fight.log[0]).toMatch(/^Fight difficulty 13 \(uses 11\)/)
  })
})

describe('spellcasting foes', () => {
  it('the sorcerer is a Magic User caster', () => {
    expect(foe('sorcerer').caster_class).toBe('Magic User')
  })

  it('one random spell of the right level per Magic User slot at that level', () => {
    const cls = findClass('Magic User')!
    for (const level of [1, 3, 5, 9]) {
      const slots = spellSlots(cls, level)
      const spells = rollFoeSpells('Magic User', level)
      expect(spells.length).toBe(slots.reduce((a, b) => a + b, 0))
      slots.forEach((n, i) => expect(spells.filter((s) => s.level === i + 1).length).toBe(n))
      for (const s of spells) {
        expect(spellsOnList('magic_user_spell_list', s.level).map((x) => x.key)).toContain(s.key)
        expect(s.used).toBe(false)
      }
    }
  })

  it('casts at the hero level in a generated fight (difficulty 7)', () => {
    const fight = generateUrbanFight(data, 7, 2, 3, [])
    const sorcerer = fight.groups[0].monsters[0]
    expect(sorcerer.casterClass).toBe('Magic User')
    expect(sorcerer.casterLevel).toBe(3)
    expect(sorcerer.spells.length).toBe(spellSlots(findClass('Magic User')!, 3).reduce((a, b) => a + b, 0))
    expect(fight.groups[1].monsters.every((m) => m.spells.length === 0 && m.casterLevel === null)).toBe(true)
    expect(fight.log.some((l) => l.startsWith('Sorcerer: Spells (Magic User level 3)'))).toBe(true)
  })

  it('rejects an unknown or non-casting caster class', () => {
    expect(() => resolveUrbanFightData([{ ...foe('vermin'), caster_class: 'Bard' }], [])).toThrow(/isn't a class/)
    expect(() => resolveUrbanFightData([{ ...foe('vermin'), caster_class: 'Fighter' }], [])).toThrow(/casts no spells/)
  })
})
