import { describe, expect, it } from 'vitest'
import { allPotions, drinkPotion, findPotion, potionWeightLb, resolvePotion, shopPotions } from './potions'
import { applyHealing, rollHealing, shDamagePoints } from './healing'
import type { Rng } from './dice'

/** RNG making successive dice come up as the given faces of a d6. */
const d6s = (...faces: number[]): Rng => {
  let i = 0
  return () => (faces[i++] - 1) / 6
}

describe('healing (SH damage table on the total)', () => {
  it('maps values through the table', () => {
    expect([1, 2, 5, 6, 9, 10].map(shDamagePoints)).toEqual([0, 1, 1, 2, 2, 4])
  })
  it('1d6+1: 2–5 heals 1, 6–7 heals 2', () => {
    expect(rollHealing('1d6+1', d6s(1)).healed).toBe(1) // total 2
    expect(rollHealing('1d6+1', d6s(4)).healed).toBe(1) // total 5
    expect(rollHealing('1d6+1', d6s(5)).healed).toBe(2) // total 6
    expect(rollHealing('1d6+1', d6s(6)).healed).toBe(2) // total 7
  })
  it('never heals above max HP (unless already above)', () => {
    expect(applyHealing(5, 2, 6)).toBe(6)
    expect(applyHealing(3, 2, null)).toBe(5)
    expect(applyHealing(8, 2, 6)).toBe(8)
  })
})

describe('potion data', () => {
  it('has all 27 BF potions, and only healing is sold (10 gp)', () => {
    expect(allPotions()).toHaveLength(27)
    expect(shopPotions().map((p) => [p.key, p.cost])).toEqual([['healing', 1000]])
  })
  it('defaults: 1d6+6 turns, 0.1 lb', () => {
    expect(findPotion('flying')).toMatchObject({ duration: '1d6+6', weight: 0.1, cost: null })
    expect(potionWeightLb([{ id: '1', key: 'flying' }, { id: '2', key: 'healing' }])).toBe(0.2)
  })
  it('rejects unknown effects and shop potions without a cost', () => {
    expect(() => resolvePotion({ key: 'x', name: 'x', effects: ['nope'] })).toThrow(/unknown effect/)
    expect(() => resolvePotion({ key: 'x', name: 'x', effects: ['flying'], shop: true })).toThrow(/cost/)
  })
})

describe('drinkPotion', () => {
  const healing = () => findPotion('healing')!

  it('heals through the table and logs the roll', () => {
    const r = drinkPotion(healing(), { currentHp: 3, maxHp: 10 }, d6s(5))
    expect(r).toMatchObject({ ok: true, healing: { healed: 2, from: 3, to: 5 }, statuses: [] })
    expect(r.ok && r.log).toBe('potion of healing: 1d6+1 = 6 (5+1) → heals 2 HP (3 → 5)')
  })
  it('refuses to heal when current HP is blank', () => {
    expect(drinkPotion(healing(), { currentHp: null, maxHp: 10 })).toMatchObject({ ok: false })
  })
  it('lasting potions become statuses with a rolled duration', () => {
    const r = drinkPotion(findPotion('invisibility')!, { currentHp: null, maxHp: null }, d6s(3))
    expect(r).toMatchObject({ ok: true, healing: null, statuses: [{ key: 'invisible', duration: { amount: 9, unit: 'turn' } }] })
  })
  it('instant non-healing effects are reported for the DM', () => {
    const r = drinkPotion(findPotion('treasure_finding')!, { currentHp: 5, maxHp: 5 })
    expect(r.ok && r.statuses).toEqual([])
    expect(r.ok && r.notes[0]).toMatch(/hoard/)
  })
})

const scores = (con: number | null, wis: number | null) => ({
  str: null, dex: null, con, int: null, wis, cha: null,
})

/** RNG making successive d8s come up as the given faces (then 1s on any later die). */
const d8s = (...faces: number[]): Rng => {
  let i = 0
  return () => (i < faces.length ? (faces[i++] - 1) / 8 : 0)
}

describe('drinker saves (2d8 vs DC 13, Hard)', () => {
  it('poison: a failed constitution save reports death for the DM', () => {
    const r = drinkPotion(findPotion('poison')!, { currentHp: 5, maxHp: 5, scores: scores(13, null) }, d8s(5, 6))
    // 2d8 = 11, +1 (CON 13) = 12 < 13
    expect(r.ok && r.saves[0].result.success).toBe(false)
    expect(r.ok && r.saves[0].result.throws).toEqual([[5, 6]])
    expect(r.ok && r.notes[0]).toMatch(/save or die/)
    expect(r.ok && r.log).toMatch(/constitution save: 2d8 \(5\+6 = 11\) \+1 constitution = 12 vs DC 13 \(Hard\): failure/)
  })
  it('poison: a successful save resists it entirely', () => {
    const r = drinkPotion(findPotion('poison')!, { currentHp: 5, maxHp: 5, scores: scores(13, null) }, d8s(6, 6))
    expect(r.ok && r.saves[0].result.success).toBe(true)
    expect(r.ok && r.notes).toEqual([])
    expect(r.ok && r.log).toMatch(/resists poison/)
  })
  it('trait and specialist bonuses passed in rollBonuses count (toxic resistance +2)', () => {
    const hero = {
      currentHp: 5,
      maxHp: 5,
      scores: scores(13, null),
      rollBonuses: (k: string) => (k === 'constitution_save' ? [{ source: 'Toxic resistance', amount: 2 }] : []),
    }
    const r = drinkPotion(findPotion('poison')!, hero, d8s(5, 6))
    // 11 + 1 + 2 = 14 ≥ 13
    expect(r.ok && r.saves[0].result.success).toBe(true)
    expect(r.ok && r.log).toMatch(/\+2 Toxic resistance/)
  })
  it('delusion: wisdom save; failing applies the lasting status', () => {
    const fail = drinkPotion(findPotion('delusion')!, { currentHp: null, maxHp: null, scores: scores(null, 10) }, d8s(5, 5))
    expect(fail.ok && fail.statuses.map((s) => s.key)).toEqual(['deluded'])
    const pass = drinkPotion(findPotion('delusion')!, { currentHp: null, maxHp: null, scores: scores(null, 10) }, d8s(7, 6))
    expect(pass.ok && pass.statuses).toEqual([])
  })
})
