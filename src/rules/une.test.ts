import { describe, expect, it } from 'vitest'
import {
  describeDiscussion,
  describeProfile,
  generateProfile,
  assignRivalRole,
  generateRivals,
  setRivalPairRelationship,
  profileTitle,
  MOOD_TABLE,
  RELATIONSHIPS,
  resolveUneTables,
  rLevelFromThreat,
  rollBearing,
  rollDiscussion,
  rollFocus,
  rollMood,
  rollMotivations,
  rollPowerLevel,
  thirdPerson,
} from './une'
import { npcsFromRivals } from './npc'
import type { Rng } from './dice'
import placeholderJson from '../data/une/placeholder.json'

/** An RNG that makes rollDie produce the given faces: each entry is [face, sides]. */
function dice(...faces: [number, number][]): Rng {
  let i = 0
  return () => {
    if (i >= faces.length) throw new Error('ran out of scripted dice')
    const [face, sides] = faces[i++]
    return (face - 0.5) / sides
  }
}

const words = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`)
/** Synthetic 100-entry tables with UNE's shape (no UNE words). */
const synthetic = resolveUneTables({
  source: 'test',
  npc_modifier: words('mod', 100),
  npc_noun: words('noun', 100),
  motivation_verb: words('verb', 100),
  motivation_noun: words('mnoun', 100),
  bearing: [12, 24, 36, 49, 62, 75, 88, 100].map((max, i) => ({ demeanor: `d${i + 1}`, max, words: words(`d${i + 1}w`, 10) })),
  focus: Array.from({ length: 33 }, (_, i) => ({ max: i === 32 ? 100 : (i + 1) * 3, value: `focus${i + 1}` })),
})

describe('UNE tables', () => {
  it('accepts the committed placeholder', () => {
    const t = resolveUneTables(placeholderJson)
    expect(t.motivationNouns.length % 5).toBe(0)
    expect(t.bearing.at(-1)?.max).toBe(100)
  })
  it('accepts the private transcription when present (100-entry lists)', async () => {
    const files = import.meta.glob('../../ref/une/*.json', { import: 'default' })
    const key = Object.keys(files)[0]
    if (!key) return // not committed: absent on other machines
    const t = resolveUneTables(await files[key]())
    for (const list of [t.modifiers, t.nouns, t.motivationVerbs, t.motivationNouns]) expect(list).toHaveLength(100)
    expect(t.bearing).toHaveLength(8)
    expect(t.bearing.every((b) => b.words.length === 10)).toBe(true)
    expect(t.focus).toHaveLength(33)
  })
  it('rejects bad data', () => {
    const ok = placeholderJson as Record<string, unknown>
    expect(() => resolveUneTables({ ...ok, npc_modifier: [] })).toThrow(/npc_modifier/)
    expect(() => resolveUneTables({ ...ok, motivation_noun: ['a', 'b', 'c'] })).toThrow(/multiple of 5/)
    expect(() => resolveUneTables({ ...ok, focus: [{ max: 50, value: 'x' }] })).toThrow(/must be 100/)
    expect(() =>
      resolveUneTables({ ...ok, focus: [{ max: 60, value: 'x' }, { max: 40, value: 'y' }, { max: 100, value: 'z' }] }),
    ).toThrow(/increase/)
    expect(() => resolveUneTables(null)).toThrow()
  })
})

describe('power level', () => {
  it('follows the book examples', () => {
    expect(rollPowerLevel(4, dice([76, 100])).power).toBe('slightly_stronger')
    expect(rollPowerLevel(3, dice([18, 100])).power).toBe('slightly_weaker')
    expect(rollPowerLevel(1, dice([100, 100])).power).toBe('much_stronger')
    expect(rollPowerLevel(5, dice([12, 100])).power).toBe('much_weaker')
  })
  it('R-level = 3 + (threat − hero level), clamped 1..5', () => {
    expect(rLevelFromThreat(4, 4)).toBe(3)
    expect(rLevelFromThreat(5, 4)).toBe(4)
    expect(rLevelFromThreat(1, 6)).toBe(1)
    expect(rLevelFromThreat(9, 2)).toBe(5)
  })
})

describe('motivations', () => {
  it('rerolls a noun from a column already used (book example: 9 then 10 → reroll to 44)', () => {
    const m = rollMotivations(synthetic, dice([3, 100], [9, 100], [70, 100], [10, 100], [44, 100], [13, 100], [95, 100]))
    expect(m.map((x) => `${x.verb} ${x.noun}`)).toEqual(['verb3 mnoun9', 'verb70 mnoun44', 'verb13 mnoun95'])
    expect(m[1].rerolled).toEqual([10])
    expect(m[2].rerolled).toEqual([])
  })
  it('gives up instead of hanging on a stuck RNG', () => {
    expect(() => rollMotivations(synthetic, () => 0.5)).toThrow(/too many rerolls/)
  })
  it('never rerolls verbs from the same column', () => {
    const m = rollMotivations(synthetic, dice([1, 100], [1, 100], [2, 100], [21, 100], [3, 100], [41, 100]))
    expect(m.map((x) => x.verb)).toEqual(['verb1', 'verb2', 'verb3'])
  })
})

describe('NPC Creator', () => {
  it('builds concept, power and motivations with a log', () => {
    const { profile, log } = generateProfile(
      synthetic,
      { rLevel: 3 },
      dice([21, 100], [45, 100], [50, 100], [1, 100], [1, 100], [2, 100], [21, 100], [3, 100], [41, 100]),
    )
    expect(profile).toMatchObject({ modifier: 'mod21', noun: 'noun45', power: 'comparable' })
    expect(profile.motivations).toHaveLength(3)
    expect(log[0]).toBe('Concept: mod21 (21) noun45 (45)')
    expect(log[1]).toMatch(/R-level 3 Standard/)
  })
  it('skips the power roll without an R-level, or uses a set power', () => {
    const rolls = () => dice([1, 100], [1, 100], [1, 100], [1, 100], [1, 100], [21, 100], [1, 100], [41, 100])
    expect(generateProfile(synthetic, { rLevel: null }, rolls()).profile.power).toBeNull()
    expect(generateProfile(synthetic, { rLevel: 3, power: 'much_stronger' }, rolls()).profile.power).toBe('much_stronger')
  })
  it('describes the NPC as a sentence', () => {
    expect(
      describeProfile({
        modifier: 'corrupt',
        noun: 'recluse',
        power: 'slightly_stronger',
        motivations: [
          { verb: 'guard', noun: 'moderation' },
          { verb: 'abuse', noun: 'pleasure' },
          { verb: 'communicate', noun: 'prosperity' },
        ],
      }),
    ).toBe('A corrupt recluse, slightly stronger than you, who guards moderation, abuses pleasure, and communicates prosperity.')
    expect(describeProfile({ modifier: 'inept', noun: 'actor', power: null, motivations: [] })).toBe('An inept actor.')
  })
  it('conjugates verbs', () => {
    expect(['possess', 'bury', 'touch', 'go', 'play', 'relate'].map(thirdPerson)).toEqual([
      'possesses',
      'buries',
      'touches',
      'goes',
      'plays',
      'relates',
    ])
  })
})

describe('conversation mood', () => {
  it('covers 1-100 exactly in every row but neutral, which skips 61-70', () => {
    for (const rel of RELATIONSHIPS) {
      const covered = new Set<number>()
      for (const [lo, hi] of MOOD_TABLE[rel]) for (let n = lo; n <= hi; n++) covered.add(n)
      const missing = Array.from({ length: 100 }, (_, i) => i + 1).filter((n) => !covered.has(n))
      expect(missing).toEqual(rel === 'neutral' ? Array.from({ length: 10 }, (_, i) => 61 + i) : [])
    }
  })
  it('reads the row and rerolls the gap', () => {
    expect(rollMood('loved', dice([1, 100])).mood).toBe('withdrawn')
    expect(rollMood('hated', dice([100, 100])).mood).toBe('forthcoming')
    expect(rollMood('hostile', dice([62, 100])).mood).toBe('neutral')
    const m = rollMood('neutral', dice([65, 100], [70, 100], [71, 100]))
    expect(m).toEqual({ mood: 'sociable', roll: 71, rerolled: [65, 70] })
  })
})

describe('bearing and focus', () => {
  it('rolls the demeanor by d100 range, then the word', () => {
    expect(rollBearing(synthetic, dice([43, 100], [6, 10]))).toEqual({
      demeanor: 'd4',
      demeanorRoll: 43,
      word: 'd4w6',
      wordRoll: 6,
    })
    expect(rollBearing(synthetic, dice([50, 100], [1, 10])).demeanor).toBe('d5')
  })
  it('skips the demeanor roll when it is chosen', () => {
    expect(rollBearing(synthetic, dice([2, 10]), 'd7')).toMatchObject({ demeanor: 'd7', demeanorRoll: null, word: 'd7w2' })
    expect(() => rollBearing(synthetic, dice([2, 10]), 'nope')).toThrow()
  })
  it('rolls the focus by range', () => {
    expect(rollFocus(synthetic, dice([64, 100])).focus).toBe('focus22')
    expect(rollFocus(synthetic, dice([100, 100])).focus).toBe('focus33')
  })
  it('makes a discussion sentence', () => {
    const d = rollDiscussion(synthetic, dice([20, 100], [1, 10], [47, 100]))
    expect(d).toMatchObject({ demeanor: 'd2', word: 'd2w1', focus: 'focus16' })
    expect(describeDiscussion({ demeanor: 'insane', word: 'madness', focus: 'allies' })).toBe(
      'Speaks of madness (insane) regarding your allies.',
    )
    expect(describeDiscussion({ demeanor: 'x', word: 'y', focus: 'the character' })).toMatch(/regarding the character\.$/)
  })
})

/** A deterministic RNG that wanders through [0, 1). */
function cycling(): Rng {
  let k = 0
  return () => (k = (k + 0.137) % 1)
}

describe('rivals', () => {
  it('rolls three rivals with power by role, a bearing each and three pair moods', () => {
    const party = generateRivals(synthetic, cycling())
    expect(party.rivals.map((r) => [r.role, r.profile.power])).toEqual([
      ['leader', 'slightly_stronger'],
      ['second', 'comparable'],
      ['lackey', 'slightly_weaker'],
    ])
    expect(party.pairs.map((p) => [p.a, p.b, p.relationship])).toEqual([
      [0, 1, 'neutral'],
      [0, 2, 'neutral'],
      [1, 2, 'neutral'],
    ])
  })
  it('become NPCs with reciprocal relations', () => {
    let n = 0
    const party = generateRivals(synthetic, cycling())
    party.pairs[0] = { ...party.pairs[0], relationship: 'distrustful', mood: { mood: 'cautious', roll: 30, rerolled: [] } }
    const npcs = npcsFromRivals(party, 'city:c1', { names: ['Stoker', '', 'Mirz'], jobs: ['noble'], makeId: () => `id${n++}` })
    expect(npcs.map((x) => x.name)).toEqual(['Stoker', profileTitle(party.rivals[1].profile), 'Mirz'])
    expect(npcs.every((x) => x.rival?.groupId === 'id0')).toBe(true)
    expect(npcs.map((x) => x.job)).toEqual(['noble', null, null])
    expect(npcs[0].relations[0]).toEqual({ npcId: 'id2', relationship: 'distrustful', mood: 'cautious' })
    expect(npcs[1].relations[0]).toEqual({ npcId: 'id1', relationship: 'distrustful', mood: 'cautious' })
    expect(npcs[2].relations).toHaveLength(2)
  })
  it('swaps roles (power follows) and rerolls a pair mood on a new relationship', () => {
    const party = generateRivals(synthetic, cycling())
    const swapped = assignRivalRole(party, 2, 'leader')
    expect(swapped.rivals.map((r) => [r.role, r.profile.power])).toEqual([
      ['lackey', 'slightly_weaker'],
      ['second', 'comparable'],
      ['leader', 'slightly_stronger'],
    ])
    expect(assignRivalRole(party, 0, 'leader')).toBe(party)
    const hated = setRivalPairRelationship(party, 1, 'hated', dice([100, 100]))
    expect(hated.pairs[1]).toMatchObject({ relationship: 'hated', mood: { mood: 'forthcoming', roll: 100 } })
    expect(hated.pairs[0]).toBe(party.pairs[0])
  })
})
