import { describe, expect, it } from 'vitest'
import { seededRng } from './dice'
import { ownedVessels } from './ships'
import { sellPrice, sellRate, shopStockFor, stockBuys, stockHasGear } from './shopStock'
import { findGear } from './gear'
import {
  fieldRepairDay,
  fieldRepairFloor,
  fullRepair,
  halfSpeedPercent,
  holdCapacityLb,
  hullDamageTaken,
  repairCrew,
  shipCondition,
} from './shipState'
import { pickSellableSpells, scrollLevel, scrollSpells } from './scrolls'

describe('ship hulls', () => {
  it('damage minus hardness; half speed at HP, sunk at 2 × HP', () => {
    expect(hullDamageTaken(10, 8)).toBe(2)
    expect(hullDamageTaken(5, 8)).toBe(0)
    expect(shipCondition(74, 75)).toBe('sound')
    expect(shipCondition(75, 75)).toBe('half_speed')
    expect(shipCondition(150, 75)).toBe('sunk')
    expect(halfSpeedPercent(100)).toBe(0)
    expect(halfSpeedPercent(0)).toBe(-50)
  })

  it('repairs: 20 % crew, field repair up to 90 %, full repair 1,500 cp / HP at 20 HP a day', () => {
    expect(repairCrew(10)).toBe(2)
    expect(repairCrew(1)).toBe(1)
    expect(repairCrew(90)).toBe(18)
    expect(fieldRepairFloor(75)).toBe(8)
    const r = fieldRepairDay(60, { crew: 10, hullHp: 75 }, seededRng(1))
    expect(r.damage).toBeGreaterThanOrEqual(8)
    expect(r.damage).toBeLessThan(60)
    expect(fieldRepairDay(9, { crew: 160, hullHp: 75 }, seededRng(1)).damage).toBe(8)
    expect(fullRepair(45)).toEqual({ costCp: 67_500, days: 3 })
    expect(holdCapacityLb(5, 0)).toBe(10_000)
    expect(holdCapacityLb(5, 10)).toBe(9_000)
  })

  it('a sunk ship sails no more; a badly damaged one sails at half speed', () => {
    const sail = (hullDamage: number) =>
      ownedVessels([{ id: 's', key: 'sailboat', ship: { hullDamage, cargoLossPct: 0, hold: { food: [], gear: [], potions: [], moneyCp: 0 } } }])
    expect(sail(0)[0].vessel.speed).toBe(100)
    expect(sail(20)[0].vessel.speed).toBe(0)
    expect(sail(40)).toEqual([])
  })
})

describe('shops by place', () => {
  const settlement = (size: 'hamlet' | 'village' | 'town' | 'metropolis') =>
    shopStockFor({ type: 'settlement', sub: size, size, name: 'X', details: [] }, true)!
  it('hamlets sell food; villages basics; towns everything (ships on the coast)', () => {
    expect(settlement('hamlet').tabs).toEqual(['food'])
    expect(settlement('village').maxItemCp).toBe(2500)
    expect(stockHasGear(settlement('village'), findGear('caravel')!)).toBe(false)
    expect(stockHasGear(settlement('village'), findGear('war_horse')!)).toBe(false)
    expect(stockHasGear(settlement('village'), findGear('riding_horse')!)).toBe(true)
    expect(stockHasGear(settlement('town'), findGear('caravel')!)).toBe(true)
    expect(settlement('town').scrollMaxLevel).toBe(3)
    expect(shopStockFor({ type: 'ruin', sub: 'ruin_city', name: 'R', details: [] }, false)).toBeNull()
  })

  it('selling: 0.6 × (1 + 0.1 × CHA mod), at least 0.4; magic only in towns', () => {
    expect(sellRate(0)).toBeCloseTo(0.6)
    expect(sellRate(2)).toBeCloseTo(0.72)
    expect(sellRate(-9)).toBe(0.4)
    expect(sellPrice(1000, 0)).toBe(600)
    expect(stockBuys(settlement('village'), true)).toBe(false)
    expect(stockBuys(settlement('village'), false)).toBe(true)
    expect(stockBuys(settlement('town'), true)).toBe(true)
    expect(stockBuys(settlement('hamlet'), false)).toBe(false)
  })

  it('20 % of each spell level is sellable (at least 1)', () => {
    const picked = pickSellableSpells(seededRng(3))
    const levels = new Set(scrollSpells().map(scrollLevel))
    for (const lvl of levels) {
      const all = scrollSpells().filter((s) => scrollLevel(s) === lvl)
      const sold = all.filter((s) => picked.includes(s.key))
      expect(sold.length).toBe(Math.max(1, Math.ceil(all.length * 0.2)))
    }
  })
})
