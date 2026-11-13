import { describe, expect, it } from 'vitest'
import { paginate } from './shopQuery'

const list = Array.from({ length: 65 }, (_, i) => i + 1)

describe('paginate', () => {
  it('splits into pages of 30', () => {
    const p1 = paginate(list, 1)
    expect(p1).toMatchObject({ page: 1, pageCount: 3, first: 1, last: 30, total: 65 })
    expect(p1.items).toHaveLength(30)
    expect(paginate(list, 3)).toMatchObject({ first: 61, last: 65, items: [61, 62, 63, 64, 65] })
  })
  it('clamps out-of-range pages', () => {
    expect(paginate(list, 9).page).toBe(3)
    expect(paginate(list, 0).page).toBe(1)
  })
  it('handles an empty list as one empty page', () => {
    expect(paginate([], 2)).toMatchObject({ page: 1, pageCount: 1, first: 0, last: 0, items: [] })
  })
})
