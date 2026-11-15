import { describe, expect, it } from 'vitest'
import { placeholderEvents, wildernessEvents } from '../data/wildernessEvents'
import { wildernessData } from '../data/wildernessData'
import { seededRng } from './dice'
import { eventDifficulty, resolveEventTables, rollEvent, threatDice } from './events'
import {
  cheapInnChance,
  contentFlavor,
  distanceToNearestCity,
  exteriorDetails,
  hostsUrbanAdventures,
  pickFlavor,
  rollFeature,
  settlementName,
} from './features'
import { hexKey, ORIGIN } from './hex'
import { applyThresholds, resetThresholds, rollHexChecks, travellerSettlementHex } from './hexChecks'
import { hitDiceCount } from './monsters'
import {
  APPROACH_MAX_FT,
  approachRound,
  encounterCandidates,
  rollEncounter,
  rollEncounterDistance,
  startApproach,
  wildernessTreasure,
} from './wildEncounter'
import { FRESH_WORLD_CLOCK, type WorldHex, type WorldState } from './world'

function world(hexes: Record<string, WorldHex>, over: Partial<WorldState> = {}): WorldState {
  return {
    seed: 1,
    size: { width: 100, height: 100 },
    cuts: { cold: 0, dry: 0, tropical: 1 },
    hexes,
    hero: ORIGIN,
    ...FRESH_WORLD_CLOCK,
    sellableSpells: [],
    ...over,
  }
}

describe('event tables', () => {
  it('the placeholder (and private file, if present) have 12 entries per table', () => {
    const t = placeholderEvents()
    expect(t.weather.wet).toHaveLength(12)
    expect(t.terrain.swamp).toHaveLength(12)
    expect(wildernessEvents().terrain.water).toHaveLength(12)
    expect(() => resolveEventTables({ weather: {}, terrain: {} })).toThrow(/12 entries/)
  })

  it('rolls weather on odd, terrain on even', () => {
    const t = placeholderEvents()
    for (let s = 1; s < 30; s++) {
      const e = rollEvent(t, 'cold', 'forest', seededRng(s))
      expect((e.kind === 'weather' ? t.weather.cold : t.terrain.forest)).toContain(e.entry)
    }
  })

  it('difficulty 9 + ⌊T/2⌋ and T dice', () => {
    expect(eventDifficulty(1)).toBe(9)
    expect(eventDifficulty(5)).toBe(11)
    expect(threatDice('Td6', 4)).toBe('4d6')
    expect(threatDice('1d4', 4)).toBe('1d4')
  })
})

describe('hex checks', () => {
  const plains: WorldHex = { t: 'plains' }
  it('event threshold: ≤ triggers and resets, otherwise +1; no feature roll on water or featured hexes', () => {
    let w = world({ [hexKey(ORIGIN)]: plains }, { eventThreshold: 8, featureThreshold: 8 })
    const r = rollHexChecks(w, ORIGIN, seededRng(3))
    expect(r.event).toBe(true)
    expect(r.eventThreshold).toBe(1)
    expect(r.feature).toBe(true)
    w = applyThresholds(w, r)
    expect(w.eventThreshold).toBe(1)
    const low = rollHexChecks(world({ [hexKey(ORIGIN)]: plains }, { eventThreshold: 0, featureThreshold: 0 }), ORIGIN, seededRng(3))
    expect(low.event).toBe(false)
    expect(low.eventThreshold).toBe(1)
    const sea = rollHexChecks(world({ [hexKey(ORIGIN)]: { t: 'sea' } }, { featureThreshold: 8 }), ORIGIN, seededRng(3))
    expect(sea.feature).toBe(false)
    expect(sea.traveller).toBe(false)
    expect(resetThresholds({ ...w, eventThreshold: 5, featureThreshold: 4 })).toMatchObject({ eventThreshold: 1, featureThreshold: 1 })
  })

  it('a traveller points to an empty land hex within 6', () => {
    const hexes: Record<string, WorldHex> = { [hexKey(ORIGIN)]: plains, [hexKey({ i: 3, j: 0 })]: plains, [hexKey({ i: 2, j: 0 })]: { t: 'sea' } }
    expect(travellerSettlementHex(world(hexes), ORIGIN, seededRng(1))).toEqual({ i: 3, j: 0 })
    expect(travellerSettlementHex(world({ [hexKey(ORIGIN)]: plains }), ORIGIN, seededRng(1))).toBeNull()
  })
})

describe('features', () => {
  const data = wildernessData()
  it('has every type and fitting flavor', () => {
    expect(data.featureTypes.filter((f) => f.type === 'settlement').map((f) => f.key)).toEqual(['hamlet', 'village', 'town', 'metropolis'])
    // Tagged lines only appear for their sub-types.
    for (let s = 0; s < 40; s++) {
      const line = pickFlavor(data, 'content', 'active', 'structure_lighthouse', seededRng(s))
      expect(line).not.toMatch(/Picks ring/)
    }
    expect(contentFlavor(data, { type: 'natural', sub: 'tar_pit' }, seededRng(2))).toBeTruthy()
    const ruin = data.featureTypeIndex.get('ruin_temple')!
    expect(exteriorDetails(data, ruin, seededRng(1)).length).toBeGreaterThanOrEqual(4)
  })

  it('rolls features: settlements get a name and a mood; inns are cheap or fancy', () => {
    const w = world({ [hexKey(ORIGIN)]: { t: 'plains' } })
    const s = rollFeature(data, w, ORIGIN, { type: 'settlement', takenNames: [] }, seededRng(4))
    expect(s.feature.size).toBeDefined()
    expect(s.mood).not.toBeNull()
    expect(s.feature.name).not.toBe('Hamlet')
    expect(hostsUrbanAdventures('hamlet')).toBe(false)
    expect(hostsUrbanAdventures('village')).toBe(true)
    expect(settlementName(['Kelford'], seededRng(1))).not.toBe('Kelford')
  })

  it('inn chance by distance to the nearest city', () => {
    expect(cheapInnChance(0)).toBeCloseTo(0.3)
    expect(cheapInnChance(10)).toBeCloseTo(0.8)
    expect(cheapInnChance(40)).toBe(0.95)
    const w = world({
      [hexKey(ORIGIN)]: { t: 'plains', f: { type: 'settlement', sub: 'town', size: 'town', name: 'A', details: [] } },
      [hexKey({ i: 4, j: 0 })]: { t: 'plains' },
    })
    expect(distanceToNearestCity(w, { i: 4, j: 0 })).toBe(4)
  })
})

describe('wilderness encounters', () => {
  it('picks monsters of the terrain with HD ≤ T + 3, no treasure rolled', () => {
    const list = encounterCandidates('forest', 1)
    expect(list.length).toBeGreaterThan(0)
    expect(list.every((m) => m.terrains.includes('forest') && hitDiceCount(m.hitDice) <= 4)).toBe(true)
    expect(encounterCandidates('dry_plains', 1).every((m) => m.terrains.includes('desert'))).toBe(true)
    const g = rollEncounter('forest', 2, seededRng(7))!
    expect(g.monsters.length).toBeGreaterThan(0)
    expect(g.monsters.every((m) => m.treasure === null)).toBe(true)
    expect(g.hoard).toBeNull()
  })

  it('a hoard encounter picks a monster that can carry it, or the best available', () => {
    const g = rollEncounter('forest', 3, seededRng(2), 5)!
    expect(g.hoard).toMatch(/^H[1-5]$/)
  })

  it('distance 2d6 × 50 or × 10; treasure 1d8 = 1 or the fixed hoard', () => {
    for (let s = 0; s < 20; s++) {
      const d = rollEncounterDistance(seededRng(s))
      expect(d.feet % 10).toBe(0)
      expect(d.feet).toBeLessThanOrEqual(600)
    }
    const g = rollEncounter('forest', 2, seededRng(7))!
    expect(wildernessTreasure({ ...g, hoard: 'H2' }).code).toBe('H2')
  })

  it('the approach phase closes in until 120 feet, or ends by slipping away', () => {
    const g = rollEncounter('plains', 2, seededRng(3))!
    let s = startApproach(g.monsters, 400)
    expect(s.outcome).toBe('approach')
    while (s.outcome === 'approach') s = approachRound(s, { kind: 'close' }, seededRng(s.round + 1))
    expect(s.outcome).toBe('fight')
    expect(s.distanceFt).toBeLessThanOrEqual(APPROACH_MAX_FT)
    const slip = approachRound(startApproach(g.monsters, 400), { kind: 'slip', stealthMods: [{ source: 't', amount: 50 }], dc: 11 }, seededRng(1))
    expect(slip.outcome).toBe('escaped')
    expect(startApproach(g.monsters, 100).outcome).toBe('fight')
  })
})
