import { describe, expect, it } from 'vitest'
import { coinCount, coinWeightLb, formatMoney, parseMoney, spendMoney } from './money'

describe('coin weight (50 coins = 1 lb)', () => {
  it('counts the displayed gp/sp/cp breakdown', () => {
    expect(coinCount(4811)).toBe(50) // 48 gp 1 sp 1 cp
    expect(coinWeightLb(4811)).toBe(1)
  })
  it('weighs every coin the same, whatever its value', () => {
    expect(coinWeightLb(5000)).toBe(1) // 50 gp
    expect(coinCount(50)).toBe(5) // 50 cp is shown as 5 sp
  })
  it('rounds down to whole pounds', () => {
    expect(coinWeightLb(4900)).toBe(0) // 49 coins
    expect(coinWeightLb(9900)).toBe(1) // 99 coins
    expect(coinWeightLb(10000)).toBe(2) // 100 coins
    expect(coinWeightLb(0)).toBe(0)
  })
})

describe('parseMoney / spendMoney', () => {
  it('reads what formatMoney writes', () => {
    expect(parseMoney(formatMoney(12345))).toBe(12345)
    expect(parseMoney('3 GP 2 sp')).toBe(320)
    expect(parseMoney('3 gold')).toBeNull()
    expect(parseMoney('')).toBeNull()
  })
  it('charges the purse, or nothing with infinite wealth', () => {
    expect(spendMoney({ moneyCp: 100 }, 40)).toBe(60)
    expect(spendMoney({ moneyCp: 10 }, 40)).toBeNull()
    expect(spendMoney({ moneyCp: 10, endlessWealth: true }, 1e9)).toBe(10)
  })
})
