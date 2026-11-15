import { describe, expect, it } from 'vitest'
import {
  assignSlot,
  drawCrime,
  drawPlot,
  dropMissingNpcs,
  hasHidden,
  openSlots,
  PLOT_KEYS,
  plotGoal,
  resolveUrbanData,
  revealAfterInvestigation,
  setupPlot,
  type RawUrbanData,
} from './plots'
import { generateProfile, resolveUneTables } from './une'
import { readPlot } from '../storage/plotSave'
import { urbanData } from '../data/urbanData'
import placeholderJson from '../data/une/placeholder.json'
import type { Rng } from './dice'

/** An RNG that makes rollDie produce the given faces: each entry is [face, sides]. */
function dice(...faces: [number, number][]): Rng {
  let i = 0
  return () => {
    if (i >= faces.length) throw new Error('ran out of scripted dice')
    const [face, sides] = faces[i++]
    return (face - 0.5) / sides
  }
}

const two = (prefix: string) => [
  { key: `${prefix}1`, name: `${prefix} one` },
  { key: `${prefix}2`, name: `${prefix} two` },
]
const raw: RawUrbanData = {
  locations: two('loc'),
  disasters: two('dis'),
  crimeTypes: two('crime'),
  crimeLocations: two('place'),
  witnesses: two('wit'),
  inactionReasons: [
    { key: 'status', name: "Culprit's status", effect: { antagonist_min_power: 'comparable' } },
    { key: 'none', name: 'No witnesses', effect: { no_witness: true } },
  ],
  groups: two('group'),
}
const data = resolveUrbanData(raw)

describe('urban data', () => {
  it('loads the real folders', () => {
    const d = urbanData()
    expect(d.locations.length).toBeGreaterThan(0)
    expect(d.inactionReasons.find((r) => r.key === 'no_witnesses')?.noWitness).toBe(true)
    expect(d.inactionReasons.find((r) => r.key === 'culprits_status')?.antagonistMinPower).toBe('comparable')
  })
  it('rejects bad effects and empty lists', () => {
    expect(() => resolveUrbanData({ ...raw, groups: [] })).toThrow(/empty/)
    expect(() =>
      resolveUrbanData({ ...raw, inactionReasons: [{ key: 'x', name: 'X', effect: { antagonist_min_power: 'huge' } }] }),
    ).toThrow(/power level/)
    expect(() => resolveUrbanData({ ...raw, inactionReasons: [{ key: 'x', name: 'X', effect: { teleport: 1 } }] })).toThrow(
      /unknown effect/,
    )
    expect(() => resolveUrbanData({ ...raw, witnesses: [{ key: 'w' }] })).toThrow(/name/)
  })
})

describe('crimes', () => {
  it('draws type, location, witness, then reason; "no witnesses" clears the witness', () => {
    const { crime, minPower } = drawCrime(data, { witness: true, reason: true }, dice([2, 2], [1, 2], [2, 2], [2, 2]))
    expect(crime).toEqual({ type: 'crime2', location: 'place1', hasWitness: true, witness: null, reason: 'none' })
    expect(minPower).toBeNull()
  })
  it("culprit's status sets the antagonist's minimum power", () => {
    const { crime, minPower } = drawCrime(data, { witness: true, reason: true }, dice([1, 2], [1, 2], [1, 2], [1, 2]))
    expect(crime.witness).toBe('wit1')
    expect(minPower).toBe('comparable')
  })
  it('a scheme has neither witness nor reason', () => {
    expect(drawCrime(data, { witness: false, reason: false }, dice([1, 2], [1, 2])).crime).toMatchObject({
      hasWitness: false,
      witness: null,
      reason: null,
    })
  })
})

const shown = (p: ReturnType<typeof setupPlot>) => p.slots.map((s) => `${s.role}${s.hidden ? ' (hidden)' : ''}`)

describe('plot setup', () => {
  it('draws one of the 8 plots uniformly', () => {
    expect(PLOT_KEYS).toHaveLength(8)
    expect(drawPlot(data, dice([3, 8], [1, 2])).key).toBe('kidnapping')
  })
  it('assassination and theft: antagonist OR target first (coin flip), the other hidden', () => {
    expect(shown(setupPlot('assassination', data, dice([1, 2])))).toEqual(['antagonist', 'target (hidden)'])
    const theft = setupPlot('theft', data, dice([2, 2]))
    expect(shown(theft)).toEqual(['antagonist (hidden)', 'target'])
    expect(theft.slots.find((s) => s.role === 'target')?.label).toBe('Victim (target)')
    expect(theft.log[1]).toMatch(/victim \(target\)/)
  })
  it('kidnapping: the target first, preferring known NPCs', () => {
    const p = setupPlot('kidnapping', data, dice())
    expect(shown(p)).toEqual(['target', 'antagonist (hidden)'])
    expect(p.slots[0].preferKnown).toBe(true)
  })
  it('disaster: location, disaster and three people to save, the last one locked', () => {
    const p = setupPlot('disaster', data, dice([2, 2], [1, 2]))
    expect(p.disaster).toEqual({ location: 'loc2', disaster: 'dis1' })
    expect(shown(p)).toEqual(['rescue', 'rescue', 'rescue'])
    expect(p.slots.map((s) => s.id)).toEqual(['rescue1', 'rescue2', 'rescue3'])
    expect(p.slots[2].note).toMatch(/action scene/)
    expect(hasHidden(p)).toBe(false)
  })
  it('scheme: one actor first, the other and the crime after an investigation', () => {
    const p = setupPlot('scheme', data, dice([2, 2], [1, 2], [2, 2]))
    expect(shown(p)).toEqual(['antagonist (hidden)', 'target'])
    expect(p.crime).toMatchObject({ type: 'crime1', location: 'place2', hasWitness: false })
    expect(p.crimeHidden).toBe(true)
    const after = revealAfterInvestigation(p, data)
    expect(shown(after)).toEqual(['antagonist', 'target'])
    expect(after.crimeHidden).toBe(false)
    expect(after.investigated).toBe(true)
    expect(revealAfterInvestigation(after, data)).toBe(after)
  })
  it('ambition: the target first', () => {
    expect(shown(setupPlot('ambition', data, dice()))).toEqual(['target', 'antagonist (hidden)'])
  })
  it("injustice: the target and the full crime; culprit's status makes the antagonist strong", () => {
    const p = setupPlot('injustice', data, dice([1, 2], [1, 2], [1, 2], [1, 2]))
    expect(p.crime).toMatchObject({ witness: 'wit1', reason: 'status' })
    const antagonist = p.slots.find((s) => s.role === 'antagonist')!
    expect(antagonist).toMatchObject({ hidden: true, minPower: 'comparable' })
  })
  it('persecution, same group: a crime victim slot and the group-help goal', () => {
    const p = setupPlot('persecution', data, dice([2, 2], [1, 2], [1, 2], [1, 2], [1, 2]))
    expect(p).toMatchObject({ group: 'group2', sameGroup: true })
    expect(p.crime?.hasWitness).toBe(true)
    expect(p.crime?.reason).toBeNull()
    expect(shown(p)).toEqual(['target', 'actor', 'antagonist (hidden)'])
    expect(plotGoal(p, data)).toMatch(/face justice and help the group two/)
  })
  it('persecution, other group: a hate crime against the target', () => {
    const p = setupPlot('persecution', data, dice([1, 2], [2, 2], [1, 2], [1, 2], [1, 2]))
    expect(p.sameGroup).toBe(false)
    expect(shown(p)).toEqual(['target', 'antagonist (hidden)'])
    expect(plotGoal(p, data)).toMatch(/hate crimes/)
  })
})

describe('filling slots', () => {
  it('assigns open slots only, one slot per NPC, and reopens slots of removed NPCs', () => {
    const p = setupPlot('assassination', data, dice([1, 2]))
    expect(assignSlot(p, 'target', 'n1')).toBe(p) // hidden
    const a = assignSlot(p, 'antagonist', 'n1')
    expect(openSlots(a)).toEqual([])
    const r = revealAfterInvestigation(a, data)
    expect(assignSlot(r, 'target', 'n1')).toBe(r) // already the antagonist
    const both = assignSlot(r, 'target', 'n2')
    expect(both.slots.map((s) => s.npcId)).toEqual(['n1', 'n2'])
    const dropped = dropMissingNpcs(both, (id) => id !== 'n2')
    expect(dropped.slots.map((s) => s.npcId)).toEqual(['n1', null])
    expect(dropMissingNpcs(dropped, () => true)).toBe(dropped)
  })
  it('round-trips through the save reader', () => {
    const p = revealAfterInvestigation(setupPlot('injustice', data, dice([1, 2], [1, 2], [1, 2], [1, 2])), data)
    expect(readPlot(JSON.parse(JSON.stringify(p)))).toEqual(p)
    expect(readPlot({ key: 'nope', slots: [] })).toBeNull()
  })
})

describe('minimum power for a new antagonist', () => {
  it('raises a weaker roll', () => {
    const tables = resolveUneTables(placeholderJson)
    let k = 0
    const rng = () => (k = (k + 0.137) % 1)
    for (let i = 0; i < 20; i++) {
      const { profile } = generateProfile(tables, { rLevel: 5, minPower: 'comparable' }, rng)
      expect(['comparable', 'slightly_stronger', 'much_stronger']).toContain(profile.power)
    }
    expect(generateProfile(tables, { rLevel: null, minPower: 'comparable' }, rng).profile.power).toBe('comparable')
  })
})
