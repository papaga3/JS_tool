import { describe, expect, it } from 'vitest'
import { allTerrains, findTerrain, resolveTerrain, type TerrainEntry } from './terrains'

const entry = (over: Partial<TerrainEntry> = {}): TerrainEntry => ({
  key: 'x',
  name: 'X',
  climate: 'temperate',
  setting: 'wilderness',
  description: 'Somewhere.',
  battle_map: { layout: 'outdoor' },
  ...over,
})

describe('terrain types (terrain/*.json)', () => {
  it('loads every Wizardawn terrain code once, plus the city', () => {
    const codes = allTerrains().map((t) => t.code).filter(Boolean)
    expect(new Set(codes).size).toBe(codes.length)
    expect([...codes].sort()).toEqual(
      ['CF', 'CH', 'CM', 'CP', 'DG', 'FW', 'PD', 'PF', 'PH', 'PM', 'PP', 'PS', 'SW', 'TF', 'TH', 'TM', 'TS'].sort(),
    )
    expect(findTerrain('city')?.battleMap.layout).toBe('street')
    expect(findTerrain('sea')?.battleMap.waterHeavy).toBe(true)
  })

  it('fills defaults and rejects bad entries', () => {
    expect(resolveTerrain(entry()).battleMap).toEqual({
      layout: 'outdoor',
      features: {},
      pondChance: 0,
      waterPatches: 0,
      waterHeavy: false,
    })
    expect(() => resolveTerrain(entry({ climate: 'hot' }))).toThrow(/climate/)
    expect(() => resolveTerrain(entry({ code: 'pf' }))).toThrow(/code/)
    expect(() => resolveTerrain(entry({ battle_map: { layout: 'cave' } }))).toThrow(/layout/)
    expect(() => resolveTerrain(entry({ battle_map: { layout: 'outdoor', features: { lava: 1 } } }))).toThrow(/lava/)
    expect(() => resolveTerrain(entry({ battle_map: { layout: 'outdoor', pond_chance: 2 } }))).toThrow(/pond_chance/)
  })
})
