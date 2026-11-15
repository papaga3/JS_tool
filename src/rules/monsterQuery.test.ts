import { describe, expect, it } from 'vitest'
import { allMonsters, buildMonsterIndex, findMonster, monsterIndex, queryMonsters, resolveMonster } from './monsters'
import { findTerrain } from './terrains'

describe('BFRPG monsters (monsters/bfrpg_monsters.json)', () => {
  it('all 293 load and resolve', () => {
    expect(allMonsters()).toHaveLength(293)
  })

  it('converted the stat block: HD = HP, attacks, number appearing, treasure', () => {
    expect(findMonster('bear_black')).toMatchObject({
      hitDice: '4',
      hp: 4,
      armorClass: 14,
      attacks: [{ text: '2 claws 1 bite +4 1d4/1d4/1d6', count: 3 }],
      treasure: { mode: 'none' }, // BF: None
    })
    expect(findMonster('ant_giant')?.treasure).toEqual({ mode: 'auto' }) // BF letters → rolled from HD
    expect(findMonster('goblin')).toMatchObject({ hp: 1, attacks: [{ weapon: true }] })
    expect(findMonster('beetle_giant_tiger')?.hp).toBe(4) // 3+1
  })

  it('same names get their HD; immunities and BF attack text are kept as special', () => {
    expect(allMonsters().filter((m) => m.name.startsWith('Purple Worm (HD '))).toHaveLength(10)
    expect(findMonster('gargoyle')?.special).toContain('Only hit by magic weapons.')
    expect(findMonster('medusa')?.special.some((s) => s.startsWith('Attacks (BF):'))).toBe(true)
  })
})

describe('queryMonsters', () => {
  it('every word must be in the name', () => {
    expect(queryMonsters({ text: 'giant ant' }).map((m) => m.name)).toEqual(['Ant, Giant'])
    expect(queryMonsters({ text: 'ORC' }).map((m) => m.key)).toContain('orc')
  })

  it('filters by HD (count) and sorts by HD then name', () => {
    const r = queryMonsters({ minHd: 4, maxHd: 4 })
    expect(r.length).toBeGreaterThan(5)
    expect(r.every((m) => m.hitDice.startsWith('4'))).toBe(true)
    const names = r.map((m) => m.name)
    expect(names).toEqual([...names].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())))
    const range = queryMonsters({ text: 'dragon', minHd: 9 })
    expect(range.map((m) => m.hitDice)).toEqual(['9', '10', '11', '30'])
  })

  it('limits results and reuses the index', () => {
    expect(queryMonsters({ limit: 5 })).toHaveLength(5)
    expect(monsterIndex()).toBe(monsterIndex())
  })

  it('works on a custom index', () => {
    const m = resolveMonster({
      key: 'x', name: 'Test Imp', armor_class: 12, hit_dice: '2+1', movement: "30'",
      number_appearing: 1, morale: 7, attacks: ['1 claw +1 1d4'], description: 'An imp.',
    })
    expect(queryMonsters({ text: 'imp', maxHd: 2 }, buildMonsterIndex([m]))).toEqual([m])
    expect(queryMonsters({ text: 'imp', maxHd: 1 }, buildMonsterIndex([m]))).toEqual([])
  })
})

describe('terrains (where monsters live)', () => {
  it('every monster terrain is a known terrain key', () => {
    const unknown = allMonsters().flatMap((m) => m.terrains.filter((t) => !findTerrain(t)).map((t) => `${m.key}: ${t}`))
    expect(unknown).toEqual([])
    expect(allMonsters().filter((m) => m.terrains.length).length).toBeGreaterThan(200)
  })
  it('filters the search by terrain', () => {
    const sea = queryMonsters({ terrain: 'sea' })
    expect(sea.length).toBeGreaterThan(0)
    expect(sea.every((m) => m.terrains.includes('sea'))).toBe(true)
    expect(queryMonsters({ text: 'triceratops', terrain: 'jungle' }).map((m) => m.name)).toEqual(['Dinosaur, Triceratops'])
  })
})
