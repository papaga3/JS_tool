import { describe, expect, it } from 'vitest'
import { dungeonData } from '../data/dungeonData'
import placeholder from '../data/dungeon/denizens_placeholder.json'
import { findClass } from './classes'
import { seededRng, type Rng } from './dice'
import {
  addSecretRoom,
  collapseNear,
  compactDirection,
  createDungeon,
  pickRoleMonsters,
  exploreProblem,
  denizenTypeCount,
  dungeonXpEarned,
  exploredCount,
  findRoom,
  isFullyExplored,
  makeNextRoom,
  rollDungeonThreat,
  rollGoal,
  rollNoise,
  roomsWithin,
  startExpedition,
  totalLocations,
  type DungeonRoom,
  type DungeonState,
} from './dungeon'
import { roomBattleMap } from './dungeonBattleMap'
import { fillHd, genericRoleMonster, missingRoles, rollEncounter, rollTreasure, roleMonster, uniqueBossEncounter } from './dungeonContents'
import { busyProblem, encounterDone, explore, leaveDungeon, newExpedition, resolveHazard, unexploredNeighbours, type Expedition } from './dungeonTurns'
import { allMonsters, findMonster, hitDiceCount } from './monsters'
import { readDungeonsState } from '../storage/dungeonSave'

/** An RNG that makes successive dice show these faces: [sides, face] pairs. */
const faces = (...rolls: [number, number][]): Rng => {
  let i = 0
  return () => {
    const [sides, face] = rolls[i++ % rolls.length]
    return (face - 0.5) / sides
  }
}
const data = () => dungeonData()
const base = (heroLevel = 3, seed = 7): DungeonState =>
  createDungeon({ id: '0,0', name: 'Test dungeon', terrain: 'dungeon', heroLevel }, data(), seededRng(seed))

describe('dungeon data', () => {
  it('loads: 5 categories, 12 types and 20 rooms each, 12 sizes, 6 roles', () => {
    const d = data()
    expect(d.categories.map((c) => c.key)).toEqual(['cavern', 'habitation', 'fortress', 'temple', 'academy'])
    for (const c of d.categories) {
      expect(d.types.filter((t) => t.category === c.key)).toHaveLength(12)
      expect(d.rooms.filter((r) => r.category === c.key)).toHaveLength(20)
    }
    expect(d.sizes.map((s) => s.d12)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    expect([...d.roleIndex.keys()].sort()).toEqual(['basic', 'beast', 'boss', 'elite', 'mage', 'minion'])
  })
  it('every sprite and tile exists under public/assets', () => {
    const d = data()
    const paths = [...d.rooms.flatMap((r) => r.decor.map((x) => x.sprite)), ...d.categories.flatMap((c) => [c.floor, c.wall])]
    const files = new Set(
      Object.keys(import.meta.glob('../../public/assets/dcss_tiles/{dungeon,item,monster}/**/*.png')).map((f) => f.replace('../../public/assets/', '')),
    )
    for (const p of paths) expect(files.has(p), p).toBe(true)
    for (const r of d.roles) if (r.token) expect(files.has(r.token), r.token).toBe(true)
  })
  it('denizen monster keys exist (placeholder and, if present, the private table); the mage casts', () => {
    type Table = { denizens: { roles: Record<string, { monster?: string }> }[] }
    const privateTable = Object.values(import.meta.glob('../../ref/sh/dungeon_denizens.json', { eager: true, import: 'default' }))
    const tables = [placeholder as Table, ...(privateTable as Table[])]
    for (const t of tables)
      for (const den of t.denizens)
        for (const r of Object.values(den.roles)) if (r.monster) expect(findMonster(r.monster), r.monster).toBeDefined()
    expect(findClass(data().roleIndex.get('mage')!.caster_class!)).toBeDefined()
  })
})

describe('creating a dungeon', () => {
  it('rolls type, size, denizens, threat and noise', () => {
    const d = base()
    expect(d.wings.length).toBeGreaterThan(0)
    expect(d.wings.every((w) => w.quota >= 1 && w.made === 0)).toBe(true)
    expect(d.denizens.length).toBe(Math.min(data().denizens.length, denizenTypeCount(false, totalLocations(d))) || d.denizens.length)
    expect(new Set(d.denizens).size).toBe(d.denizens.length)
    expect(d.noise).toBeGreaterThanOrEqual(1)
    expect(d.noise).toBeLessThanOrEqual(6)
    expect(d.rooms).toEqual([])
    expect(d.log.length).toBeGreaterThanOrEqual(5)
  })
  it('denizen types: 1 for small sizes or ≤ 12 locations, 2 for 13–24, 3 for 25+', () => {
    expect(denizenTypeCount(true, 18)).toBe(1)
    expect(denizenTypeCount(false, 12)).toBe(1)
    expect(denizenTypeCount(false, 13)).toBe(2)
    expect(denizenTypeCount(false, 24)).toBe(2)
    expect(denizenTypeCount(false, 25)).toBe(3)
  })
  it('threat adjustment rows (L = 4)', () => {
    expect(rollDungeonThreat(4, faces([6, 1], [6, 1], [4, 1], [4, 4])).value).toBe(1) // 2: 4 + 1 − 4 = 1
    expect(rollDungeonThreat(4, faces([6, 1], [6, 2])).value).toBe(3) // 3: L − 1
    expect(rollDungeonThreat(1, faces([6, 1], [6, 2])).value).toBe(1) // min 1
    expect(rollDungeonThreat(4, faces([6, 3], [6, 4])).value).toBe(4) // 7: L
    expect(rollDungeonThreat(4, faces([6, 6], [6, 6], [4, 3])).value).toBe(9) // 12: L + 3 + 2
  })
  it('row 5: later expeditions are at T + 1d4, rolled once', () => {
    const d = { ...base(), threat: { roll: 5, value: 3, rise: null, laterBonus: null, log: '' } }
    const first = startExpedition(d, faces([4, 2])).dungeon
    expect(first.threat.value).toBe(3)
    const second = startExpedition(first, faces([4, 2])).dungeon
    expect(second.threat).toMatchObject({ value: 5, laterBonus: 2 })
    expect(startExpedition(second, faces([4, 4])).dungeon.threat.value).toBe(5)
  })
  it('noise ⌊2d6 ÷ 2⌋ stays within 1–6', () => {
    const rng = seededRng(3)
    for (let i = 0; i < 200; i++) {
      const n = rollNoise(rng).noise
      expect(n).toBeGreaterThanOrEqual(1)
      expect(n).toBeLessThanOrEqual(6)
    }
  })
})

describe('layout', () => {
  const big = (): DungeonState => ({ ...base(), wings: [{ quota: 30, made: 0, stairsRoom: null }], extraRooms: 0 })
  it('the first room is the entrance at slot 0,0; 1d10 1–8 go NW, N, NE, E, SE, S, SW, W', () => {
    let d = makeNextRoom(big(), null, seededRng(1)).dungeon
    expect(d.rooms[0]).toMatchObject({ n: 1, level: 0, x: 0, y: 0 })
    const expected = [
      [-1, -1],
      [0, -1],
      [1, -1],
      [1, 0],
      [1, 1],
      [0, 1],
      [-1, 1],
      [-1, 0],
    ]
    for (let k = 1; k <= 8; k++) {
      const r = makeNextRoom(d, 'r1', faces([10, k], [6, 6], [6, 6], [6, 6], [6, 6], [6, 6], [6, 6]))
      expect([r.room.x, r.room.y]).toEqual(expected[k - 1])
      d = r.dungeon
    }
    expect(d.rooms.find((r) => r.n === 1)!.links).toHaveLength(8)
  })
  it('rooms are 2–4 squares a side inside their slot', () => {
    let d = makeNextRoom(big(), null, seededRng(2)).dungeon
    const rng = seededRng(5)
    for (let i = 0; i < 20; i++) d = makeNextRoom(d, d.rooms[d.rooms.length - 1].id, rng).dungeon
    for (const r of d.rooms) {
      expect(r.rect.w).toBeGreaterThanOrEqual(2)
      expect(r.rect.h).toBeGreaterThanOrEqual(2)
      expect(r.rect.x + r.rect.w).toBeLessThanOrEqual(4)
      expect(r.rect.y + r.rect.h).toBeLessThanOrEqual(4)
    }
  })
  it('an occupied slot is joined, then 1 in 6 stairs (here a 1) to another level', () => {
    let d = makeNextRoom(big(), null, seededRng(1)).dungeon
    d = makeNextRoom(d, 'r1', faces([10, 4])).dungeon // r2 to the east
    const r = makeNextRoom(d, 'r2', faces([10, 8], [6, 1], [2, 1]))
    expect(r.room.level).not.toBe(0)
    expect(findRoom(r.dungeon, 'r2')!.links).toContain('r1')
    expect(findRoom(r.dungeon, 'r2')!.stairs[0]).toMatchObject({ to: r.room.id })
  })
  it('the compact direction never grows the bounding box when a free slot inside it exists', () => {
    let d = makeNextRoom(big(), null, seededRng(1)).dungeon
    d = makeNextRoom(d, 'r1', faces([10, 4])).dungeon // (1,0)
    d = makeNextRoom(d, 'r2', faces([10, 6])).dungeon // (1,1)
    const dir = compactDirection(d, findRoom(d, 'r1')!, seededRng(1))
    expect(dir).toBe('S') // (0,1): stays within 2 × 2
  })
  it('wings: the last room of a wing gets the stairs to the next wing, on a fresh level', () => {
    let d: DungeonState = { ...base(), wings: [{ quota: 2, made: 0, stairsRoom: null }, { quota: 2, made: 0, stairsRoom: null }], stairs: 'down' }
    d = makeNextRoom(d, null, seededRng(1)).dungeon
    d = makeNextRoom(d, 'r1', seededRng(2)).dungeon
    expect(d.wings[0].stairsRoom).toBe('r2')
    const into = makeNextRoom(d, 'r2', seededRng(3))
    expect(into.room).toMatchObject({ wing: 1, level: -1 })
    expect(() => makeNextRoom(into.dungeon, 'r1', seededRng(1))).toThrow()
  })
  it('secret rooms add 1 to the size and never chain; collapses make rooms impassable', () => {
    let d = makeNextRoom(big(), null, seededRng(1)).dungeon
    const s = addSecretRoom(d, 'r1', seededRng(4))!
    expect(s.room.secret).toBe(true)
    expect(totalLocations(s.dungeon)).toBe(totalLocations(d) + 1)
    expect(addSecretRoom(s.dungeon, s.room.id)).toBeNull()
    d = makeNextRoom(s.dungeon, 'r1', faces([10, 4])).dungeon
    const c = collapseNear(d, 'r1', 1)
    expect(c.dungeon.rooms.filter((r) => r.collapsed)).toHaveLength(1)
    expect(roomsWithin(c.dungeon, findRoom(c.dungeon, 'r1')!, 2).some((r) => r.collapsed)).toBe(false)
  })
})

describe('denizen role monsters (picked by average HD)', () => {
  const avg = (role: 'basic' | 'minion' | 'elite' | 'boss') => data().roleIndex.get(role)!.avg_hd!
  const hd = (key: string) => Math.max(1, hitDiceCount(findMonster(key)!.hitDice))
  it('picks each role with an avg_hd a BFRPG monster within avg_hd ± 1, distinct per denizen', () => {
    for (let seed = 1; seed < 40; seed++) {
      const { picks } = pickRoleMonsters('forest', data(), seededRng(seed))
      for (const role of ['basic', 'minion', 'elite', 'boss'] as const) {
        expect(picks[role]).toBeDefined()
        expect(Math.abs(hd(picks[role]!) - avg(role))).toBeLessThanOrEqual(1)
      }
      expect(picks.mage).toBeUndefined()
      expect(picks.civilian).toBeUndefined()
      expect(new Set(Object.values(picks)).size).toBe(Object.values(picks).length)
    }
  })
  it("prefers the hex's terrain, falling back to any monster", () => {
    const pool = allMonsters()
    const local = pool.filter((m) => m.terrains.includes('forest'))
    for (let seed = 1; seed < 20; seed++) {
      const { picks } = pickRoleMonsters('forest', data(), seededRng(seed), pool)
      for (const role of ['basic', 'minion', 'elite', 'boss'] as const) {
        const inRange = local.filter((m) => Math.abs(Math.max(1, hitDiceCount(m.hitDice)) - avg(role)) <= 1)
        if (inRange.length) expect(findMonster(picks[role]!)!.terrains).toContain('forest')
      }
    }
    expect(pickRoleMonsters('nowhere', data(), seededRng(1)).picks.boss).toBeDefined()
  })
  it('a new dungeon stores the picks and its encounters use them', () => {
    const d = base(3, 5)
    for (const k of d.denizens) expect(d.roleMonsters?.[k]?.elite).toBeDefined()
    const den = d.denizens[0]
    const elite = d.roleMonsters![den]!.elite!
    const e = rollEncounter({ ...d, seenRoles: Object.fromEntries(d.denizens.map((k) => [k, []])) }, { data: data(), threat: 3, heroLevel: 3, rng: seededRng(2) }, { forceMissing: true })
    expect(e.groups.some((g) => g.role === 'elite' && g.monsters[0].key === elite)).toBe(true)
  })
})

describe('encounters and treasure', () => {
  const ctx = (threat = 3, seed = 9) => ({ data: data(), threat, heroLevel: 3, rng: seededRng(seed) })
  it('"N HD worth": whole monsters with their real HD, then 1-HD minions, summing to N', () => {
    for (let seed = 1; seed < 30; seed++) {
      const den = data().denizens[seed % data().denizens.length]
      const f = fillHd(9, ['minion', 'elite'], den, ctx(3, seed))
      const sum = f.groups.flatMap((g) => g.monsters).reduce((s, m) => s + Math.max(1, hitDiceCount(m.hitDice)), 0)
      expect(sum).toBe(9)
    }
  })
  it('a BFRPG stat block wins; generic roles scale with T and AC is already ours', () => {
    const den = { ...data().denizens[0], roles: { ...data().denizens[0].roles, elite: { name: 'Big one', monster: 'ogre' } } }
    expect(roleMonster('elite', den, ctx())).toMatchObject({ key: 'ogre', name: 'Big one (Ogre)' })
    const picked = { ...den, roles: { ...den.roles, elite: { name: 'Big one', monster: 'ogre', picked: true } } }
    expect(roleMonster('elite', picked, ctx()).name).toBe('Ogre')
    const boss = genericRoleMonster('boss', 'Boss', { data: data(), threat: 4 })
    expect(boss).toMatchObject({ hitDice: '7', armorClass: 15 })
    expect(boss.attacks[0]).toMatchObject({ bonus: 7, damage: ['2d8'] })
    const beast = genericRoleMonster('beast', 'Beast', { data: data(), threat: 2 })
    expect(beast.attacks[0].count).toBe(2)
  })
  it('wandering encounters carry no treasure; the unique boss carries its highest H', () => {
    const d = base()
    for (let seed = 1; seed < 20; seed++) {
      const e = rollEncounter(d, ctx(3, seed), { wandering: true })
      expect(e.groups.flatMap((g) => g.monsters).every((m) => m.treasure === null)).toBe(true)
    }
    const u = uniqueBossEncounter(d, ctx(3, 4))
    expect(u.unique).toBe(true)
    expect(u.groups[0].monsters[0].treasure).toMatch(/^H\d+/)
  })
  it('treasure table: C uses T (capped at C9); 18 is a full trove taking 1d6 turns', () => {
    expect(rollTreasure(4, false, false, faces([6, 5], [6, 5], [6, 5])).treasure?.codes).toEqual(['C4 ×1/10'])
    const full = rollTreasure(12, false, false, faces([6, 6], [6, 6], [6, 6], [6, 3]))
    expect(full.treasure).toMatchObject({ codes: ['C9'], gatherTurns: 3 })
    expect(rollTreasure(3, false, false, faces([6, 1], [6, 1], [6, 1])).fakeHazard).toBe(true)
  })
})

describe('goal, XP and leaving', () => {
  it('goal: d20 + rooms past halfway ≥ 20; last room 1d2', () => {
    const d = { ...base(), wings: [{ quota: 10, made: 0, stairsRoom: null }] }
    expect(rollGoal(d, 3, false, faces([20, 19])).found).toBe(false)
    expect(rollGoal(d, 8, false, faces([20, 17])).found).toBe(true) // 17 + 3
    expect(rollGoal(d, 10, true, faces([20, 1], [2, 1]))).toMatchObject({ found: false, absent: true })
    expect(rollGoal(d, 10, true, faces([20, 1], [2, 2]))).toMatchObject({ found: true })
  })
  it('XP: ⌊explored ÷ 10⌋, or 1 for a fully explored small dungeon; leaving pays the difference', () => {
    const room = (n: number, explored: boolean): DungeonRoom => ({
      id: `r${n}`, n, wing: 0, level: 0, x: n, y: 0, rect: { x: 0, y: 0, w: 2, h: 2 }, typeKey: null, explored,
      dead: false, collapsed: false, secret: false, links: [], stairs: [], contents: null, decor: [],
    })
    const withRooms = (quota: number, explored: number): DungeonState => ({
      ...base(),
      wings: [{ quota, made: quota, stairsRoom: null }],
      rooms: Array.from({ length: Math.max(explored, 1) }, (_, i) => room(i + 1, i < explored)),
    })
    expect(dungeonXpEarned(withRooms(25, 7))).toBe(0)
    expect(dungeonXpEarned(withRooms(25, 15))).toBe(1)
    expect(dungeonXpEarned(withRooms(6, 6))).toBe(1)
    expect(dungeonXpEarned(withRooms(19, 19))).toBe(1)
    const first = leaveDungeon(withRooms(25, 15))
    expect(first.xp).toBe(1)
    expect(leaveDungeon({ ...withRooms(25, 25), xpPaid: first.dungeon.xpPaid }).xp).toBe(1)
  })
})

describe('an expedition, start to end', () => {
  it('explores a whole dungeon (resolving everything) without errors', () => {
    for (let seed = 1; seed <= 25; seed++) {
      let d = base(2, seed)
      let e: Expedition = newExpedition(d.id)
      const ctx = { data: data(), heroLevel: 2, rng: seededRng(seed * 31) }
      for (let guard = 0; guard < 400 && !isFullyExplored(d); guard++) {
        // Resolve whatever is in the way.
        if (e.wandering) e = encounterDone(d, e, 'wandering', 'won').expedition
        const c = findRoom(d, e.roomId)?.contents
        if (c?.hazard && c.hazard.active && !c.hazard.resolved) {
          const r = resolveHazard(d, e, true, 'saved')
          d = r.dungeon
          e = r.expedition
        }
        if (findRoom(d, e.roomId)?.contents?.encounter && !findRoom(d, e.roomId)!.contents!.encounter!.resolved) {
          const r = encounterDone(d, e, 'room', 'won')
          d = r.dungeon
          e = r.expedition
        }
        expect(busyProblem(d, e)).toBeNull()
        try {
          const step = explore(d, e, ctx)
          d = step.dungeon
          e = step.expedition
          continue
        } catch {
          // Nothing new from here: go (as if by Teleport) to a room that still leads on.
        }
        const from = d.rooms.find((r) => r.explored && !r.collapsed && r.id !== e.roomId && !exploreProblem(d, r))
        const back = d.rooms.find((r) => r.explored && unexploredNeighbours(d, r).length)
        const target = from ?? back
        if (!target) break
        e = { ...e, roomId: target.id }
      }
      expect(isFullyExplored(d), `seed ${seed}`).toBe(true)
      expect(missingRoles(d), `seed ${seed}`).toEqual([])
      expect(d.goal.roomId !== null || d.goal.absent).toBe(true)
      expect(exploredCount(d)).toBe(totalLocations(d))
      const map = roomBattleMap(d, d.rooms[0], data().categories[0])
      expect(map.width).toBe(d.rooms[0].rect.w * 5 + 2)
      const saved = readDungeonsState({ version: 1, data: { dungeons: { [d.id]: d }, expedition: e } })
      expect(saved?.dungeons[d.id].rooms.length).toBe(d.rooms.length)
      expect(saved?.expedition?.dungeonId).toBe(d.id)
    }
  })
})
