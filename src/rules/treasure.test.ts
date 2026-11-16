import { describe, expect, it } from 'vitest'
import placeholder from '../data/treasure/treasure_placeholder.json'
import { treasureFlavor } from '../data/treasureData'
import { createEmptyCharacter } from '../character/character'
import { seededRng, type Rng } from './dice'
import { applyLoot } from './loot'
import {
  allMagicItems,
  BFRPG_POTION_KEYS,
  MAGIC_ARMOR_KEYS,
  MAGIC_ITEM_TABLES,
  MAGIC_WEAPON_KEYS,
  rollMagicArmor,
  rollMagicResult,
  rollMagicWeapon,
  rollMisc,
  rollRing,
} from './magicItems'
import { findArmor } from './armor'
import { findPotion } from './potions'
import { findWeapon } from './weapons'
import {
  parseTroveRef,
  resolveTreasureTables,
  rollGp,
  rollTreasureText,
  rollTrove,
  type TreasureContext,
  type TreasureTablesRaw,
} from './treasure'
import { valuableName, valuableSalePrice, valuableSaleRate } from './valuables'

const privateRaw = Object.values(import.meta.glob('../../ref/sh/treasure.json', { eager: true, import: 'default' }))[0] as
  | TreasureTablesRaw
  | undefined

const tables = resolveTreasureTables(placeholder as unknown as TreasureTablesRaw, 'placeholder')
const ctx = (rng: Rng = seededRng(7)): TreasureContext => ({ tables, flavor: treasureFlavor(), rng })
/** An rng that always lands on the highest face. */
const top: Rng = () => 0.999999

describe('treasure tables', () => {
  it('the placeholder resolves (every code, every grade × type)', () => {
    expect(tables.troves.size).toBe(34)
  })
  it.runIf(!!privateRaw)("the user's private SH tables resolve", () => {
    const t = resolveTreasureTables(privateRaw!, 'private')
    expect(t.troves.get('M2')?.contents).toEqual([{ gp: '2d4x100' }])
  })
  it('rejects a missing code or a bad line', () => {
    const raw = placeholder as unknown as TreasureTablesRaw
    expect(() => resolveTreasureTables({ ...raw, troves: raw.troves.filter((t) => t.key !== 'H7') }, 'placeholder')).toThrow(/H7/)
    const bad = raw.troves.map((t) => (t.key === 'G1' ? { ...t, contents: [{ n: '1d6', grade: 'shiny', type: 'gem' }] } : t))
    expect(() => resolveTreasureTables({ ...raw, troves: bad as never }, 'placeholder')).toThrow(/G1.*grade/)
  })
})

describe('rolls', () => {
  it('rolls "dice x mult" in gp', () => {
    expect(rollGp('2d6+8x2000', top)?.gp).toBe(20 * 2000)
    expect(rollGp('1d6', top)?.gp).toBe(6)
    expect(rollGp('1d6+4 x 1,000', top)?.gp).toBe(10000)
    expect(rollGp('lots')).toBeNull()
  })
  it('parses trove codes and shares', () => {
    expect(parseTroveRef('H5')).toEqual({ code: 'H5', category: 'H', share: 1 })
    expect(parseTroveRef('C4 ×1/10')).toMatchObject({ code: 'C4', share: 0.1 })
    expect(parseTroveRef('G11')).toBeNull()
    expect(parseTroveRef('Endless')).toBeNull()
  })
  it('a trove gives coins in cp, and a share scales them', () => {
    const full = rollTrove('M4', ctx(top))
    expect(full.coinsCp).toBe(12 * 6000 * 100) // placeholder M4: 2d6 × 6000 gp
    expect(rollTrove('M4', ctx(top), 0.25).coinsCp).toBe(Math.floor(12 * 6000 * 100 * 0.25))
    expect(full.log[0]).toMatch(/^M4 /)
  })
  it('rolls valuables with a value, a weight and a flavor name', () => {
    const loot = rollTreasureText('3 costly gems', ctx())
    expect(loot.valuables).toHaveLength(3)
    for (const v of loot.valuables) expect(v).toMatchObject({ type: 'gem', grade: 'costly', weight: 0 })
    expect(loot.valuables.every((v) => v.valueCp > 0 && v.name.length > 0)).toBe(true)
  })
  it('reads the other treasure texts the app produces', () => {
    const t = rollTreasureText('H2 + valuables worth 300 gp + object worth 2 gp 5 sp (heavy)', ctx())
    expect(t.valuables.filter((v) => v.type === 'art').map((v) => [v.valueCp, v.weight])).toEqual([
      [30000, 5],
      [250, 50],
    ])
    expect(rollTreasureText('Endless', ctx()).endless).toBe(true)
    expect(rollTreasureText('a dragon', ctx()).log[0]).toMatch(/note it yourself/)
  })
  it('high troves hold magic items, rolled into app items', () => {
    const loot = rollTrove('G10', ctx(seededRng(3)))
    expect(loot.magic.length).toBeGreaterThan(0)
  })
})

describe('magic items (BFRPG tables)', () => {
  it('every data table is covered with no gaps or overlaps', () => {
    for (const table of MAGIC_ITEM_TABLES) {
      const rows = allMagicItems().filter((m) => m.table === table).sort((a, b) => a.roll[0] - b.roll[0])
      const die = table === 'elemental' ? 8 : 100
      let next = table === 'scroll' ? 36 : 1 // scroll rows 01–35 are spell scrolls (in code)
      for (const r of rows) {
        expect(r.roll[0], `${table} ${r.name}`).toBe(next)
        next = r.roll[1] + 1
      }
      expect(next - 1, table).toBe(die)
    }
  })
  it('the coded tables name items that exist', () => {
    for (const k of BFRPG_POTION_KEYS) expect(findPotion(k), k).toBeDefined()
    for (const k of MAGIC_WEAPON_KEYS) expect(findWeapon(k), k).toBeDefined()
    for (const k of MAGIC_ARMOR_KEYS) expect(findArmor(k), k).toBeDefined()
  })
  it('every result kind produces something', () => {
    for (const r of ['potion', 'scroll', 'weapon', 'armor', 'wand', 'ring', 'misc'] as const)
      for (let seed = 1; seed <= 20; seed++) expect(rollMagicResult(r, seededRng(seed)).found.length, `${r} ${seed}`).toBeGreaterThan(0)
  })
  it('a ring is a ring, a misc item is not', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const ring = rollRing(seededRng(seed)).found[0]
      expect(ring.kind === 'item' && ring.item.kind).toBe('ring')
      const misc = rollMisc(seededRng(seed)).found[0]
      expect(misc.kind === 'item' && misc.item.name.startsWith('Ring ')).toBe(false)
    }
  })
  it('magic weapons and armor carry their bonus', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const w = rollMagicWeapon(seededRng(seed)).found[0]
      if (w.kind !== 'weapon') throw new Error('not a weapon')
      expect(w.magic.atk).not.toBe(0)
      const a = rollMagicArmor(seededRng(seed)).found[0]
      if (a.kind !== 'armor') throw new Error('not armor')
      expect(a.armor.magic).toBeDefined()
    }
  })
})

describe('valuables', () => {
  it('sell for 25–60 % by Charisma', () => {
    expect(valuableSaleRate(3)).toBeCloseTo(0.25)
    expect(valuableSaleRate(18)).toBeCloseTo(0.6)
    expect(valuableSaleRate(25)).toBeCloseTo(0.6)
    expect(valuableSalePrice(10000, 18)).toBe(6000)
    expect(valuableSaleRate(null)).toBeCloseTo(valuableSaleRate(10))
  })
  it('get flavor names from our tables', () => {
    expect(valuableName('gem', 'priceless', treasureFlavor(), seededRng(1))).toMatch(/^[A-Z]/)
    expect(valuableName('clothing', 'cheap', treasureFlavor(), seededRng(1))).toMatch(/ /)
  })
})

describe('applyLoot', () => {
  it('puts everything on the character', () => {
    let n = 0
    const id = () => `id${n++}`
    const loot = rollTreasureText('Endless + 2 cheap jewelry', ctx())
    const weapon = rollMagicWeapon(seededRng(4))
    const armor = rollMagicArmor(seededRng(4))
    const c = applyLoot(
      createEmptyCharacter(),
      { ...loot, coinsCp: 500, magic: [...weapon.found, ...armor.found, { kind: 'potion', key: 'healing', name: 'potion of healing' }] },
      id,
    )
    expect(c.moneyCp).toBe(500)
    expect(c.endlessWealth).toBe(true)
    expect(c.valuables).toHaveLength(2)
    expect(c.potions).toEqual([{ id: expect.any(String), key: 'healing' }])
    expect(c.weapons[0].magic).toBeDefined() // the first empty tray row
    expect(c.weapons).toHaveLength(3)
    expect(c.armors[0]).toMatchObject({ equipped: false })
  })
})
