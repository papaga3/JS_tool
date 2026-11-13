import { describe, expect, it } from 'vitest'
import {
  allServices,
  findService,
  maintenanceFeeCp,
  resolveService,
} from './services'

describe('resolveService', () => {
  it('flattens cost groups into tiers in authored order', () => {
    const s = resolveService({
      key: 'spell',
      name: 'Spell casting',
      type: 'onetime',
      cost: [{ minor: 1000, major: 5000 }],
    })
    expect(s.tiers).toEqual([
      { key: 'minor', label: 'minor', cost: 1000 },
      { key: 'major', label: 'major', cost: 5000 },
    ])
  })
  it('labels tier keys readably', () => {
    const s = resolveService({ key: 'p', name: 'p', type: 'continuous', cost: [{ per_day: 200 }] })
    expect(s.tiers[0].label).toBe('per day')
  })
  it('rejects unknown types, missing costs and bad costs', () => {
    expect(() => resolveService({ key: 'x', name: 'x', type: 'weekly', cost: [{ a: 1 }] })).toThrow(/type/)
    expect(() => resolveService({ key: 'x', name: 'x', type: 'onetime', cost: [] })).toThrow(/no cost/)
    expect(() =>
      resolveService({ key: 'x', name: 'x', type: 'onetime', cost: [{ a: -5 }] }),
    ).toThrow(/non-negative/)
  })
})

describe('service data', () => {
  it('loads items/services/*.json', () => {
    expect(allServices().length).toBeGreaterThan(0)
    expect(findService('ship_passage')?.type).toBe('continuous')
  })
})

describe('maintenanceFeeCp', () => {
  it('sums active continuous services and hired specialists per day', () => {
    const passage = findService('ship_passage')!
    const porter = 20 // porter's cost_per_day in items/specialist
    expect(
      maintenanceFeeCp(
        [{ id: '1', key: 'ship_passage', tier: passage.tiers[0].key }],
        [{ id: 'a', key: 'porter' }, { id: 'b', key: 'porter' }],
      ),
    ).toBe(passage.tiers[0].cost + 2 * porter)
  })
  it('is 0 with nothing active, and ignores data that has disappeared', () => {
    expect(maintenanceFeeCp([], [])).toBe(0)
    expect(maintenanceFeeCp([{ id: '1', key: 'gone', tier: 'x' }], [{ id: 'a', key: 'gone' }])).toBe(0)
  })
})
