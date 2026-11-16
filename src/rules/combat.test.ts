import { describe, expect, it } from 'vitest'
import {
  callMoraleCheck,
  endHeroTurn,
  frayTargets,
  heroActionProblem,
  heroAttack,
  heroFray,
  heroGivesUp,
  heroMove,
  rollDamage,
  heroAttackProblem,
  heroMoveOptions,
  heroMoveTo,
  quickHeal,
  quickHealAmount,
  setEnemySize,
  setEnemySpellUsed,
  startCombat,
  type BattleSetup,
  type CombatState,
  type HeroCombatant,
} from './combat'
import { emptyMap, gap, setCell, type BattleMap, type Pos } from './battleMap'
import { resolveMonster, spawnMonster, type MonsterEntry } from './monsters'

const seq = (...values: number[]) => {
  let i = 0
  return () => values[i++ % values.length]
}
const face = (f: number, sides: number) => (f - 1) / sides + 0.001

const hero: HeroCombatant = {
  name: 'Hero',
  hp: 8,
  maxHp: 8,
  armorClass: 15,
  level: 2,
  frayDie: '1d8',
  omniFray: false,
  attacks: [
    {
      id: 'sword',
      name: 'Sword',
      rollKey: 'melee_attack_roll',
      modifiers: [{ source: 'attack bonus', amount: 2 }],
      damage: '1d8',
      rangeFt: 0,
    },
  ],
}

const entry = (over: Partial<MonsterEntry>): MonsterEntry => ({
  key: 'goblin',
  name: 'Goblin',
  armor_class: 12,
  hit_dice: 1,
  movement: "30'",
  number_appearing: 1,
  morale: 7,
  attacks: ['1 bite +1 1d6'],
  treasure: null,
  description: 'A goblin.',
  ...over,
})
const enemy = (id: string, over: Partial<MonsterEntry> = {}) => ({
  instance: spawnMonster(resolveMonster(entry(over)), [], () => 0, id),
})

/** A fight with no surprise; initiative dice from `init` (one per enemy). */
const fight = (setups: ReturnType<typeof enemy>[], init: number[] = setups.map(() => 1)): CombatState =>
  startCombat(hero, setups, null, seq(...init.map((f) => face(f, 8))))

describe('damage table (the total of the roll)', () => {
  it('1 → 0, 2–5 → 1, 6–9 → 2, 10+ → 4', () => {
    expect(rollDamage('1d20', seq(face(1, 20))).points).toBe(0)
    expect(rollDamage('1d20', seq(face(5, 20))).points).toBe(1)
    expect(rollDamage('1d20', seq(face(9, 20))).points).toBe(2)
    expect(rollDamage('2d6', seq(face(5, 6), face(5, 6)))).toMatchObject({ points: 4, log: '2d6 (5+5) = 10 → 4 damage' })
  })
})

describe('starting a fight', () => {
  it('rolls 1d8 initiative per enemy; the hero always acts first in round 1', () => {
    const s = fight([enemy('a'), enemy('b')], [3, 7])
    expect(s.enemies.map((e) => e.initiative)).toEqual([3, 7])
    expect(s).toMatchObject({ round: 1, turn: { moveUsed: 0, dashed: false, action: false, fray: false }, outcome: null })
  })

  it('DEX mod adds to initiative', () => {
    const s = startCombat(hero, [{ ...enemy('a'), dexMod: 2 }], null, seq(face(3, 8)))
    expect(s.enemies[0].initiative).toBe(5)
  })

  it("the hero's surprise round: a free turn, then round 1 starts with the hero (enemies don't act)", () => {
    const s = startCombat(hero, [enemy('a')], 'hero', seq(face(1, 8)))
    expect(s.round).toBe(0)
    const next = endHeroTurn(s, seq(face(20, 20)))
    expect(next).toMatchObject({ round: 1, hero: { hp: 8 } })
  })

  it("the enemies' surprise round: they attack at once, then round 1 is the hero's", () => {
    // initiative 1d8; bite d20 20 → hit, 1d6 = 6 → 2 damage
    const s = startCombat(hero, [enemy('a')], 'enemies', seq(face(1, 8), face(20, 20), face(6, 6)))
    expect(s).toMatchObject({ round: 1, hero: { hp: 6 } })
  })
})

describe("the hero's turn", () => {
  it('a move, then one action; a second move uses the action', () => {
    let s = heroMove(fight([enemy('a')]))
    expect(s.turn).toMatchObject({ moveUsed: 6, action: false })
    s = heroMove(s)
    expect(s.turn).toMatchObject({ moveUsed: 12, dashed: true, action: true })
    expect(heroActionProblem(s, 'action')).toMatch(/already acted/)
    expect(heroMove(s)).toBe(s)
  })

  it('an attack: d20 + modifiers vs AC, then damage through the table', () => {
    // d20 10 + 2 = 12 vs AC 12: hit; 1d8 = 6 → 2 damage: a 1 HD goblin dies
    const s = heroAttack(fight([enemy('a', { hit_dice: '2+1' })]), 'sword', 'a', seq(face(10, 20), face(6, 8)))
    expect(s.enemies[0]).toMatchObject({ hp: 1, status: 'active' })
    expect(s.turn.action).toBe(true)
    const miss = heroAttack(fight([enemy('a')]), 'sword', 'a', seq(face(9, 20)))
    expect(miss.enemies[0].hp).toBe(1)
  })

  it('the Fray Die: once per turn, always hits, only HD ≤ level (unless omni)', () => {
    const s = fight([enemy('small', { hit_dice: 2 }), enemy('big', { hit_dice: 3, morale: 13 })])
    expect(frayTargets(s).map((e) => e.id)).toEqual(['small'])
    const hit = heroFray(s, 'small', seq(face(6, 8))) // 6 → 2 damage
    expect(hit.enemies[0]).toMatchObject({ hp: 0, status: 'dead' })
    expect(heroActionProblem(hit, 'fray')).toMatch(/once per turn/)
    expect(heroFray(s, 'big', seq(face(8, 8)))).toBe(s) // HD 3 > level 2
    const omni = { ...s, hero: { ...s.hero, omniFray: true } }
    expect(frayTargets(omni).map((e) => e.id)).toEqual(['small', 'big'])
  })

  it('giving up loses the fight', () => {
    expect(heroGivesUp(fight([enemy('a')])).outcome).toBe('lost')
  })
})

describe("the enemies' turn", () => {
  it('they act in initiative order, damage goes through the table, then a new round starts', () => {
    // a init 2, b init 6 → b first. b: d20 20 hit, 1d6 = 1 → 0 dmg. a: d20 15 + 1 = 16 vs 15 hit, 1d6 = 5 → 1.
    const s = fight([enemy('a'), enemy('b')], [2, 6])
    const next = endHeroTurn(s, seq(face(20, 20), face(1, 6), face(15, 20), face(5, 6)))
    expect(next.hero.hp).toBe(7)
    expect(next.round).toBe(2)
    expect(next.turn).toEqual({ moveUsed: 0, dashed: false, action: false, fray: false })
    expect(next.log.filter((l) => l.startsWith('Goblin, bite'))).toHaveLength(2)
  })

  it('an option with several strikes rolls each one; "choose" monsters use one option', () => {
    const bear = enemy('bear', { attacks: ['2 claws +4 1d3/1d3', '1 bite +4 1d6'] })
    // option 1d2 = 1 (claws); claw 1: d20 20 hit, 1d3 = 3 → 1; claw 2: d20 20 hit, 1d3 = 3 → 1
    const next = endHeroTurn(fight([bear]), seq(face(1, 2), face(20, 20), face(3, 3), face(20, 20), face(3, 3)))
    expect(next.hero.hp).toBe(6)
  })

  it('the hero at 0 HP loses', () => {
    const s = { ...fight([enemy('a')]), hero: { ...hero, hp: 1 } }
    const next = endHeroTurn(s, seq(face(20, 20), face(6, 6)))
    expect(next).toMatchObject({ outcome: 'lost', hero: { hp: 1 } }) // 0 HP: lost, left at 1 HP
  })
})

describe('morale', () => {
  it('2d6 higher than morale → it flees; undisciplined (< 9) enemies check when an ally dies', () => {
    // three goblins (morale 7): kill one with the Fray Die (6 → 2); the other two check: 4+4 = 8 > 7 flees, 1+1 holds
    const s = fight([enemy('a'), enemy('b'), enemy('c')])
    const next = heroFray(s, 'a', seq(face(6, 8), face(4, 6), face(4, 6), face(1, 6), face(1, 6)))
    expect(next.enemies.map((e) => [e.status, e.moraleChecks])).toEqual([
      ['dead', 0],
      ['fled', 1],
      ['active', 1],
    ])
  })

  it('disciplined enemies (≥ 9) only check once half are dead', () => {
    const s = fight([enemy('a', { morale: 10 }), enemy('b', { morale: 10 }), enemy('c', { morale: 10 }), enemy('d', { morale: 10 })])
    const one = heroFray(s, 'a', seq(face(6, 8)))
    expect(one.enemies.every((e) => e.moraleChecks === 0)).toBe(true)
    // a second death (2 of 4 = half): b's death → c and d check (1+1 holds)
    const two = heroFray({ ...one, turn: { ...one.turn, fray: false } }, 'b', seq(face(6, 8), face(1, 6)))
    expect(two.enemies.map((e) => e.moraleChecks)).toEqual([0, 0, 1, 1])
    expect(two.halfDeadChecked).toBe(true)
  })

  it('at most 2 checks; passing 2 hardens its will', () => {
    let s = fight([enemy('a', { morale: 12 })])
    s = callMoraleCheck(s, 'a', seq(face(1, 6)))
    s = callMoraleCheck(s, null, seq(face(1, 6)))
    expect(s.enemies[0]).toMatchObject({ moraleChecks: 2, steadfast: true, status: 'active' })
    expect(callMoraleCheck(s, 'a', seq(face(6, 6)))).toBe(s)
  })

  it('morale 13 never flees; the last enemy fleeing wins the fight', () => {
    const brave = callMoraleCheck(fight([enemy('a', { morale: 13 })]), 'a', seq(face(6, 6)))
    expect(brave.enemies[0].status).toBe('active')
    const coward = callMoraleCheck(fight([enemy('a', { morale: 2 })]), 'a', seq(face(6, 6)))
    expect(coward).toMatchObject({ outcome: 'won' })
    expect(coward.enemies[0].status).toBe('fled')
  })
})

describe('enemy spells', () => {
  const caster = () => {
    const e = enemy('s')
    return {
      instance: {
        ...e.instance,
        casterClass: 'Magic User',
        casterLevel: 2,
        spells: [
          { key: 'sleep', name: 'Sleep', level: 1, used: false },
          { key: 'light', name: 'Light', level: 1, used: false },
        ],
      },
    }
  }

  it('the DM marks a spell cast, and can undo it', () => {
    const s = setEnemySpellUsed(fight([caster()]), 's', 0, true)
    expect(s.enemies[0].spells.map((x) => x.used)).toEqual([true, false])
    expect(s.log.at(-1)).toBe('Goblin casts Sleep (level 1; 1 spell left).')
    const undone = setEnemySpellUsed(s, 's', 0, false)
    expect(undone.enemies[0].spells[0].used).toBe(false)
    expect(undone.log.at(-1)).toBe('Goblin: Sleep marked as not cast.')
  })

  it('ignores no-op changes and unknown spells', () => {
    const s = fight([caster()])
    expect(setEnemySpellUsed(s, 's', 0, false)).toBe(s)
    expect(setEnemySpellUsed(s, 's', 5, true)).toBe(s)
    expect(setEnemySpellUsed(s, 'x', 0, true)).toBe(s)
  })
})

describe('on a battle map', () => {
  const battle = (enemies: Record<string, Pos>, map: BattleMap = emptyMap(14, 5)): BattleSetup => ({
    map,
    terrain: 'dungeon',
    size: 'small',
    startFeet: 40,
    hero: { x: 1, y: 2 },
    enemies,
  })
  const onMap = (setups: ReturnType<typeof enemy>[], at: Record<string, Pos>, map?: BattleMap, h: HeroCombatant = hero) =>
    startCombat(h, setups, null, seq(face(1, 8)), battle(at, map))
  const shooter = (id: string) => {
    const e = enemy(id)
    return { instance: { ...e.instance, attacks: e.instance.attacks.map((a) => ({ ...a, rangeFt: 50 })) } }
  }

  it("the hero moves 30' free; up to 30' more spends the action", () => {
    let s = onMap([enemy('a')], { a: { x: 12, y: 2 } })
    const options = heroMoveOptions(s)
    expect(options.get(2 * 14 + 7)).toEqual({ cost: 6, dash: false })
    expect(options.get(2 * 14 + 9)).toEqual({ cost: 8, dash: true })
    expect(Math.max(...[...options.values()].map((o) => o.cost))).toBeLessThanOrEqual(12)
    expect(options.has(2 * 14 + 12)).toBe(false) // the enemy's square
    s = heroMoveTo(s, { x: 5, y: 2 })
    expect(s.field!.hero).toEqual({ x: 5, y: 2 })
    expect(s.turn).toMatchObject({ moveUsed: 4, action: false })
    s = heroMoveTo(s, { x: 9, y: 2 })
    expect(s.turn).toMatchObject({ moveUsed: 8, dashed: true, action: true })
    expect(s.log.at(-1)).toBe("You move to J3 (20' of movement, using your action).")
  })

  it('melee needs an adjacent target', () => {
    const s = onMap([enemy('a')], { a: { x: 4, y: 2 } })
    expect(heroAttackProblem(s, 'sword', 'a')).toMatch(/Not adjacent/)
    expect(heroAttack(s, 'sword', 'a')).toBe(s)
    const near = onMap([enemy('a')], { a: { x: 2, y: 3 } })
    expect(heroAttackProblem(near, 'sword', 'a')).toBeNull()
  })

  it("the Fray Die needs the selected weapon's reach; a Magic User's hits anywhere", () => {
    const s = onMap([enemy('a')], { a: { x: 6, y: 2 } })
    expect(frayTargets(s, 'sword')).toEqual([])
    expect(heroActionProblem(s, 'fray', 'sword')).toMatch(/in reach of your weapon/)
    const mu = onMap([enemy('a')], { a: { x: 6, y: 2 } }, emptyMap(14, 5), { ...hero, omniFray: true })
    expect(frayTargets(mu, 'sword').map((e) => e.id)).toEqual(['a'])
    const bow = { ...hero, attacks: [{ ...hero.attacks[0], id: 'bow', rangeFt: 60 }] }
    expect(frayTargets(onMap([enemy('a')], { a: { x: 6, y: 2 } }, undefined, bow), 'bow').map((e) => e.id)).toEqual(['a'])
  })

  it('melee enemies close in along the shortest path, then attack when adjacent', () => {
    // Goblin 30': 6 squares. From column 12 to column 2 is 10 squares.
    let s = onMap([enemy('a')], { a: { x: 12, y: 2 } })
    s = endHeroTurn(s, seq(face(20, 20), face(6, 6)))
    expect(s.enemies[0].pos).toEqual({ x: 6, y: 2 })
    expect(s.hero.hp).toBe(8)
    s = endHeroTurn(s, seq(face(20, 20), face(6, 6)))
    expect(gap({ pos: s.field!.hero, size: 'normal' }, { pos: s.enemies[0].pos!, size: 'normal' })).toBe(1)
    expect(s.hero.hp).toBe(6)
  })

  it('walls make them go around', () => {
    let map = emptyMap(14, 5)
    for (let y = 0; y < 4; y++) map = setCell(map, { x: 4, y }, { terrain: 'wall' })
    const s = endHeroTurn(onMap([enemy('a')], { a: { x: 6, y: 0 } }, map), seq(face(1, 20)))
    // Around the wall's open end (row 4): 6 squares get it next to the hero.
    expect(s.enemies[0].pos).toEqual({ x: 2, y: 2 })
    expect(s.log).toContain("Goblin moves to C3 (30' of movement).")
  })

  it('shooters keep their distance and shoot (within half range, not adjacent)', () => {
    const s = endHeroTurn(onMap([shooter('s')], { s: { x: 12, y: 2 } }), seq(face(20, 20), face(1, 6)))
    const d = gap({ pos: s.field!.hero, size: 'normal' }, { pos: s.enemies[0].pos!, size: 'normal' })
    expect(d).toBe(5)
    expect(s.log.some((l) => l.startsWith('Goblin, bite'))).toBe(true)
  })

  it("missile penalties lower the enemy's attack bonus (and are logged)", () => {
    let map = emptyMap(14, 5)
    map = setCell(map, { x: 2, y: 2 }, { terrain: 'heavy_cover' })
    // Already in range: the shooter stays at 5 squares, behind heavy cover.
    const s = endHeroTurn(onMap([shooter('s')], { s: { x: 6, y: 2 } }, map), seq(face(15, 20)))
    expect(s.log.find((l) => l.startsWith('Goblin (heavy cover -4)'))).toBeDefined()
  })

  it('a fleeing enemy leaves the map', () => {
    const s = callMoraleCheck(onMap([enemy('a')], { a: { x: 5, y: 2 } }), 'a', seq(face(6, 6), face(6, 6)))
    expect(s.enemies[0]).toMatchObject({ status: 'fled', pos: null })
    expect(s.log.some((l) => /runs off the battlefield/.test(l))).toBe(true)
  })

  it('the DM changes size: growing needs a free 2×2 block, else it is refused', () => {
    const s = onMap([enemy('a')], { a: { x: 6, y: 2 } })
    const big = setEnemySize(s, 'a', 'large')
    expect(big.enemies[0]).toMatchObject({ size: 'large', pos: { x: 6, y: 2 } })
    expect(setEnemySize(big, 'a', 'normal').enemies[0]).toMatchObject({ size: 'normal', pos: { x: 6, y: 2 } })
    let map = emptyMap(14, 5)
    for (const p of [{ x: 5, y: 2 }, { x: 7, y: 2 }, { x: 6, y: 1 }, { x: 6, y: 3 }]) map = setCell(map, p, { terrain: 'wall' })
    const boxed = setEnemySize(onMap([enemy('a')], { a: { x: 6, y: 2 } }, map), 'a', 'large')
    expect(boxed.enemies[0].size).toBe('normal')
    expect(boxed.log.at(-1)).toBe("Goblin can't grow: no free 2×2 space around it.")
  })
})

describe('after-fight quick heal (user)', () => {
  const ended = (startHp: number, hp: number, maxHp = 10): CombatState => {
    const s = startCombat({ ...hero, hp: startHp, maxHp }, [enemy('a')], null, seq(face(1, 8)))
    return { ...s, hero: { ...s.hero, hp }, outcome: 'won' }
  }

  it('heals only damage taken in this fight: 7/10 → 6/10 heals back to 7', () => {
    const s = ended(7, 6)
    expect(quickHealAmount(s)).toBe(1)
    expect(quickHeal(s).hero.hp).toBe(7)
  })
  it('heals at most 2 HP', () => {
    expect(quickHeal(ended(10, 4)).hero.hp).toBe(6)
  })
  it('works after a lost fight too, once only', () => {
    const s = quickHeal({ ...ended(5, 1), outcome: 'lost' })
    expect(s.hero.hp).toBe(3)
    expect(quickHealAmount(s)).toBe(0)
    expect(quickHeal(s)).toBe(s)
  })
  it('nothing while the fight runs, when no HP was lost, or for an older save', () => {
    expect(quickHealAmount({ ...ended(7, 5), outcome: null })).toBe(0)
    expect(quickHealAmount(ended(7, 7))).toBe(0)
    expect(quickHealAmount({ ...ended(7, 5), startHp: undefined })).toBe(0)
  })
})
