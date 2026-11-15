import { describe, expect, it } from 'vitest'
import { allMonsters, DEFAULT_MONSTER_TOKEN, isTokenPath, monsterTokenUrl, resolveMonster, spawnMonster, type MonsterEntry } from './monsters'
import { foeMonster } from './urbanFight'
import { urbanFightData } from '../data/urbanData'
import { monsterInfo } from './itemInfo'

// The PNG files under public/assets/ (paths only; nothing is loaded).
const PNGS = new Set(
  Object.keys(import.meta.glob('../../public/assets/**/*.png')).map((p) => p.replace(/^.*public\/assets\//, '')),
)

const wolf: MonsterEntry = {
  key: 'wolf',
  name: 'Wolf',
  armor_class: 13,
  hit_dice: 2,
  movement: "60'",
  number_appearing: '2d6',
  morale: 8,
  attacks: ['1 bite +2 1d6'],
  description: 'A grey wolf.',
}

describe('monster tokens', () => {
  it('a monster without a token gets the default one', () => {
    expect(resolveMonster(wolf).token).toBe(DEFAULT_MONSTER_TOKEN)
    const own = resolveMonster({ ...wolf, token: 'dcss_tiles/monster/animals/wolf.png' })
    expect(own.token).toBe('dcss_tiles/monster/animals/wolf.png')
    expect(spawnMonster(own, [], () => 0.5, 'w1').token).toBe('dcss_tiles/monster/animals/wolf.png')
  })

  it('rejects a token that is not a PNG path under public/assets/', () => {
    for (const bad of ['wolf', 'x/wolf.svg', '../secret.png', '/abs/wolf.png', 'a//b.png'])
      expect(() => resolveMonster({ ...wolf, token: bad }), bad).toThrow(/"token"/)
    expect(isTokenPath('dcss_tiles/monster/animals/wolf.png')).toBe(true)
  })

  it('builds the URL from the base, falling back to the default', () => {
    expect(monsterTokenUrl('a/b.png', '/')).toBe('/assets/a/b.png')
    expect(monsterTokenUrl('a/b.png', '/app')).toBe('/app/assets/a/b.png')
    expect(monsterTokenUrl(null, '/')).toBe(`/assets/${DEFAULT_MONSTER_TOKEN}`)
  })

  it('the default token and every token a monster or urban foe names exist', () => {
    expect(PNGS.has(DEFAULT_MONSTER_TOKEN)).toBe(true)
    expect(allMonsters().filter((m) => !PNGS.has(m.token)).map((m) => `${m.key}: ${m.token}`)).toEqual([])
    const foes = [...urbanFightData().foes.values()]
    expect(foes.filter((f) => f.token && !PNGS.has(f.token)).map((f) => f.key)).toEqual([])
    expect(foeMonster(urbanFightData().foes.get('vermin')!, 1).token).toBe('dcss_tiles/monster/animals/grey_rat.png')
  })

  it('every converted BFRPG monster has its own token', () => {
    expect(allMonsters().filter((m) => m.token === DEFAULT_MONSTER_TOKEN).map((m) => m.key)).toEqual([])
  })
})

describe('monster sheet (info window)', () => {
  it('shows the stat block and the token; a spawned enemy shows its HP and treasure', () => {
    const m = resolveMonster({ ...wolf, token: 'dcss_tiles/monster/animals/wolf.png', special: ['pack tactics'] })
    const info = monsterInfo(m)
    expect(info.title).toBe('Wolf')
    expect(info.token).toBe('dcss_tiles/monster/animals/wolf.png')
    expect(info.lines).toContainEqual({ label: 'Attacks', value: '1 bite +2 1d6' })
    expect(info.lines).toContainEqual({ label: 'Appearing', value: '2d6' })
    expect(info.notes.map((n) => n.text)).toEqual(['pack tactics', 'A grey wolf.'])
    const e = spawnMonster(m, [], () => 0.5, 'w1')
    expect(monsterInfo({ ...e, hp: 1 }).lines).toContainEqual({ label: 'HP', value: '1/2' })
    expect(monsterInfo(e).lines.some((l) => l.label === 'Treasure')).toBe(true)
    // On the battle map's Inspect: how it moves and how big it is.
    expect(monsterInfo(e).lines).toContainEqual({ label: 'Movement', value: e.movementText })
    expect(monsterInfo({ ...e, size: 'large' }).lines).toContainEqual({ label: 'Size', value: 'large (2×2)' })
  })

  it('shortens a long description', () => {
    const long = resolveMonster({ ...wolf, description: 'word '.repeat(200) })
    const text = monsterInfo(long).notes.at(-1)!.text
    expect(text.length).toBeLessThanOrEqual(401)
    expect(text.endsWith('…')).toBe(true)
  })
})
