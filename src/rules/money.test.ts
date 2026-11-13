import { describe, expect, it } from 'vitest'
import { coinCount, coinWeightLb } from './money'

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
