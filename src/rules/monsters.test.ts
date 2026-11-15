import { describe, expect, it } from 'vitest'
import {
  ENDLESS_TREASURE,
  isSupremeMonster,
  hitDiceCount,
  rollMonsterTreasure,
  treasureChance,
  treasureRange,
  hitDiceToHp,
  parseAttack,
  parseTreasureCode,
  readyAttacks,
  resolveMonster,
  rollAttackOption,
  rollNumberAppearing,
  spawnGroup,
  spawnMonster,
  type MonsterEntry,
} from './monsters'
import type { ResolvedWeapon } from './weapons'

const seq = (...values: number[]) => {
  let i = 0
  return () => values[i++ % values.length]
}
const face = (f: number, sides: number) => (f - 1) / sides + 0.001

const sword = { key: 'sword', name: 'Sword', damage: '1d8', atk: 0, enchantment: 1 } as ResolvedWeapon
const dagger = { key: 'dagger', name: 'Dagger', damage: '1d4', atk: 1, enchantment: 0 } as ResolvedWeapon
const guard: MonsterEntry = {
  key: 'guard',
  name: 'Guard',
  armor_class: 14,
  hit_dice: 2,
  movement: "30'",
  number_appearing: '1d4',
  morale: 9,
  attacks: ['weapon +2'],
  special: ['shield wall'],
  description: 'A city guard.',
}

const bear: MonsterEntry = {
  key: 'bear',
  name: 'Bear',
  armor_class: 13,
  hit_dice: '4+1',
  movement: "40'",
  skill_bonus: 1,
  number_appearing: '1d4',
  treasure: 'h2',
  morale: 8,
  attacks: ['2 claws +4 1d3/1d3', '1 bite +4 1d6'],
  description: 'A big, hungry bear.',
}

describe('hit dice = HP', () => {
  it('adds the modifier, minimum 1', () => {
    expect(hitDiceToHp('3+2')).toBe(5)
    expect(hitDiceToHp('1-1')).toBe(1)
    expect(hitDiceToHp('2-3')).toBe(1)
    expect(hitDiceToHp('4')).toBe(4)
    expect(hitDiceToHp(6)).toBe(6)
    expect(hitDiceToHp('½')).toBe(1)
    expect(hitDiceToHp('2**')).toBe(2)
    expect(hitDiceToHp('lots')).toBeNull()
  })
})

describe('attacks', () => {
  it('parses "2 claws +4 1d3/1d3"', () => {
    expect(parseAttack('2 claws +4 1d3/1d3')).toEqual({
      groups: [{ count: 2, name: 'claws' }],
      count: 2,
      name: 'claws',
      bonus: 4,
      damage: ['1d3', '1d3'],
      weapon: false,
      text: '2 claws +4 1d3/1d3',
    })
  })

  it('one damage roll applies to every attack; names may have spaces; bonuses may be negative', () => {
    expect(parseAttack('2 claws +4 1d3').damage).toEqual(['1d3', '1d3'])
    expect(parseAttack('1 tail lash -1 2d4+1')).toMatchObject({ name: 'tail lash', bonus: -1, damage: ['2d4+1'] })
  })

  it('several strike groups in one option: "2 kicks 2 claws + 10 1d6/1d6/1d6/1d6" is four attacks', () => {
    expect(parseAttack('2 kicks 2 claws + 10 1d6/1d6/1d6/1d6')).toMatchObject({
      groups: [
        { count: 2, name: 'kicks' },
        { count: 2, name: 'claws' },
      ],
      count: 4,
      name: 'kicks, claws',
      bonus: 10,
      damage: ['1d6', '1d6', '1d6', '1d6'],
    })
    expect(parseAttack('1 gore 2 hooves +3 2d4').damage).toEqual(['2d4', '2d4', '2d4'])
    expect(parseAttack('1 bite 1 tail sting +5 1d8/1d4+1')).toMatchObject({ count: 2, damage: ['1d8', '1d4+1'] })
    expect(() => parseAttack('2 kicks 2 claws +10 1d6/1d6')).toThrow(/one per attack \(4\)/)
  })

  it('rejects bad lines', () => {
    expect(() => parseAttack('claws 1d3')).toThrow(/must look like/)
    expect(() => parseAttack('claws +4 1d3')).toThrow(/must look like/)
    expect(() => parseAttack('2 claws bite +4 1d3')).not.toThrow() // "claws bite" is one name
    expect(() => parseAttack('2 claws +4 1d3/1d3/1d3')).toThrow(/one per attack/)
    expect(() => parseAttack('1 bite +4 lots')).toThrow(/dice roll/)
  })
})

describe('treasure codes', () => {
  it('accepts G1–G10, C1–C9, H1–H11, M1–M4', () => {
    expect(parseTreasureCode('G10')).toEqual({ category: 'G', level: 10 })
    expect(parseTreasureCode('h11')).toEqual({ category: 'H', level: 11 })
    expect(parseTreasureCode('C10')).toBeNull()
    expect(parseTreasureCode('M5')).toBeNull()
    expect(parseTreasureCode('X1')).toBeNull()
  })
})

describe('resolveMonster', () => {
  it('normalizes an entry', () => {
    expect(resolveMonster(bear)).toMatchObject({
      hp: 5,
      hitDice: '4+1',
      skillBonus: 1,
      numberAppearing: '1d4',
      treasure: { mode: 'fixed', code: 'H2' },
      attackMode: 'choose',
      attacks: [{ count: 2, name: 'claws' }, { count: 1, name: 'bite' }],
    })
    expect(resolveMonster({ ...bear, number_appearing: 1, skill_bonus: undefined, treasure: null })).toMatchObject({
      numberAppearing: '1',
      skillBonus: 0,
      treasure: { mode: 'none' },
    })
    expect(resolveMonster({ ...bear, treasure: undefined }).treasure).toEqual({ mode: 'auto' })
    expect(resolveMonster({ ...bear, treasure: 'auto' }).treasure).toEqual({ mode: 'auto' })
    expect(resolveMonster({ ...bear, treasure: 'none' }).treasure).toEqual({ mode: 'none' })
  })

  it('throws on bad data, naming the monster', () => {
    expect(() => resolveMonster({ ...bear, hit_dice: 'x' })).toThrow(/monster "bear": "hit_dice"/)
    expect(() => resolveMonster({ ...bear, description: ' ' })).toThrow(/description/)
    expect(() => resolveMonster({ ...bear, treasure: 'Z9' })).toThrow(/treasure/)
    expect(() => resolveMonster({ ...bear, morale: 14 })).toThrow(/morale/)
    expect(resolveMonster({ ...bear, morale: 13 }).morale).toBe(13)
    expect(() => resolveMonster({ ...bear, number_appearing: 'some' })).toThrow(/number_appearing/)
    expect(() => resolveMonster({ ...bear, attacks: [] })).toThrow(/at least one attack/)
    expect(() => resolveMonster({ ...bear, attacks: ['bite'] })).toThrow(/monster "bear": attack "bite"/)
    expect(() => resolveMonster({ ...bear, attack_mode: 'both' as never })).toThrow(/attack_mode/)
  })
})

describe('special skills', () => {
  it('are kept as a list (default empty) and checked', () => {
    expect(resolveMonster(guard).special).toEqual(['shield wall'])
    expect(resolveMonster(bear).special).toEqual([])
    expect(() => resolveMonster({ ...guard, special: [''] })).toThrow(/special/)
    expect(() => resolveMonster({ ...guard, special: 'poison' as never })).toThrow(/special/)
  })
})

describe('weapon attacks ("weapon +x")', () => {
  it('parses with an optional count', () => {
    expect(parseAttack('weapon +2')).toMatchObject({ count: 1, bonus: 2, weapon: true, damage: [] })
    expect(parseAttack('2 weapons + 3')).toMatchObject({ count: 2, bonus: 3, weapon: true })
  })

  it('a spawned weapon-user gets a random weapon; its attacks use the weapon stats', () => {
    const g = spawnMonster(resolveMonster(guard), [sword, dagger], seq(face(1, 2)), 'g1')
    expect(g).toMatchObject({ id: 'g1', hp: 2, maxHp: 2, armorClass: 14, special: ['shield wall'], description: 'A city guard.' })
    expect(g.weapon).toEqual({ key: 'sword', name: 'Sword', damage: '1d8+1', bonus: 1, rangeFt: 0 })
    expect(g.attacks[0]).toMatchObject({ bonus: 3, damage: ['1d8+1'], strikes: ['Sword'] })
    const d = spawnMonster(resolveMonster(guard), [sword, dagger], seq(face(2, 2)))
    expect(d.attacks[0]).toMatchObject({ bonus: 3, damage: ['1d4'] })
  })

  it('monsters without weapon attacks get no weapon; with no weapons available, unarmed 1d2', () => {
    expect(spawnMonster(resolveMonster(bear), [sword]).weapon).toBeNull()
    expect(spawnMonster(resolveMonster(guard), []).attacks[0]).toMatchObject({ bonus: 2, damage: ['1d2'] })
  })

  it('a group rolls its number appearing; each gets its own weapon', () => {
    // 1d4 = 2; guard 1: sword, treasure d100 = 99 (none); guard 2: dagger, d100 = 10 (≤ 20%) → H1–H2: 1d2 = 2
    const { monsters, log } = spawnGroup(
      resolveMonster(guard),
      [sword, dagger],
      seq(face(2, 4), face(1, 2), face(99, 100), face(2, 2), face(10, 100), face(2, 2)),
    )
    expect(monsters.map((m) => [m.weapon?.key, m.treasure])).toEqual([
      ['sword', null],
      ['dagger', 'H2'],
    ])
    expect(log).toEqual(['Guard: 1d4 (2) → 2 appear', 'Weapons: Sword, Dagger', 'Treasure: H2'])
    expect(rollNumberAppearing(resolveMonster({ ...guard, number_appearing: 3 })).count).toBe(3)
  })
})

describe('attacking: each strike has its own attack roll and damage roll', () => {
  const [claws, bite] = readyAttacks(resolveMonster(bear), null)

  it('rolls every strike separately', () => {
    // claw 1: d20 15 +4 = 19 hit, 1d3 = 2; claw 2: d20 5 +4 = 9 miss
    const r = rollAttackOption(claws, 13, seq(face(15, 20), face(2, 3), face(5, 20)))
    expect(r.map((x) => [x.strike, x.total, x.hit, x.damage?.total ?? null])).toEqual([
      ['claws', 19, true, 2],
      ['claws', 9, false, null],
    ])
    expect(r[0].log).toBe('claws: d20 (15) +4 = 19 vs AC 13: hit, 1d3 (2) = 2 damage')
  })

  it('natural 20 always hits, natural 1 always misses', () => {
    expect(rollAttackOption(bite, 30, seq(face(20, 20), face(6, 6)))[0]).toMatchObject({ hit: true, critical: true })
    expect(rollAttackOption(bite, 2, seq(face(1, 20)))[0]).toMatchObject({ hit: false, fumble: true })
  })
})

describe('monster treasure (rolled when created)', () => {
  it('HD is the hit dice count', () => {
    expect([hitDiceCount('3+2'), hitDiceCount('1-1'), hitDiceCount('½'), hitDiceCount('12**')]).toEqual([3, 1, 0, 12])
  })

  it('chance: 20% up to HD 5, rising to 100% at HD 11', () => {
    expect([0, 1, 5, 6, 7, 8, 9, 10, 11, 20].map(treasureChance)).toEqual([20, 20, 20, 33, 47, 60, 73, 87, 100, 100])
  })

  it('range: H(HD−3) to H(HD), within H1–H11; HD 1–5 at most H3', () => {
    const r = (hd: number) => { const x = treasureRange(hd); return `H${x.min}–H${x.max}` }
    expect([0, 1, 2, 3, 4, 5, 6, 8, 11, 14, 20].map(r)).toEqual([
      'H1–H1', 'H1–H1', 'H1–H2', 'H1–H3', 'H1–H3', 'H2–H3', 'H3–H6', 'H5–H8', 'H8–H11', 'H11–H11', 'H11–H11',
    ])
  })

  it('rolls d100 vs the chance, then a hoard in range', () => {
    const ogre = resolveMonster({ ...bear, hit_dice: 8, treasure: undefined }) // 60%, H5–H8
    expect(rollMonsterTreasure(ogre, seq(face(60, 100), face(4, 4)))).toEqual({
      code: 'H8',
      log: 'Bear: treasure d100 = 60 vs 60%: H8 (H5–H8)',
    })
    expect(rollMonsterTreasure(ogre, seq(face(61, 100))).code).toBeNull()
  })

  it('fixed and none rules roll nothing', () => {
    expect(rollMonsterTreasure(resolveMonster(bear), () => 0.99).code).toBe('H2')
    expect(rollMonsterTreasure(resolveMonster({ ...bear, treasure: null }), () => 0).code).toBeNull()
  })
})

describe('supreme monsters (HD 25+)', () => {
  it('always carry the Endless treasure, with no roll', () => {
    const tarrasque = resolveMonster({ ...bear, hit_dice: '25+5', treasure: undefined })
    expect(isSupremeMonster(tarrasque)).toBe(true)
    expect(rollMonsterTreasure(tarrasque, () => 0.99)).toEqual({
      code: ENDLESS_TREASURE,
      log: 'Bear: a supreme monster (HD 25): Endless treasure',
    })
    expect(isSupremeMonster(resolveMonster({ ...bear, hit_dice: 24 }))).toBe(false)
  })

  it('"endless" can also be set by hand', () => {
    expect(resolveMonster({ ...bear, treasure: 'endless' }).treasure).toEqual({ mode: 'fixed', code: 'Endless' })
  })
})
