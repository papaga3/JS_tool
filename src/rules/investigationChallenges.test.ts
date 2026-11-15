import { describe, expect, it } from 'vitest'
import {
  bribeCostCp,
  challengePlan,
  challengeText,
  drawChallenge,
  findChallenge,
  INVESTIGATION_CHALLENGES,
  manualChallenge,
  needsActor,
  type SceneChallenge,
} from './challenges'
import {
  cancelScene,
  checkFailedIntoFight,
  emptyScenes,
  resolveScene,
  setChallengeActor,
  startNestedConflict,
  startScene,
  type SceneState,
} from './scenes'
import { readScenes } from '../storage/sceneSave'

const LOCATIONS = [
  { key: 'docks', name: 'Docks' },
  { key: 'temple', name: 'Temple' },
]
/** An RNG returning these values in turn. */
const seq = (...values: number[]) => {
  let i = 0
  return () => values[i++ % values.length]
}
/** The value that makes a die of `sides` show `face`. */
const face = (f: number, sides: number) => (f - 1) / sides + 0.001
const d10 = (f: number) => () => face(f, 10)

/** An investigation scene in progress with this drawn challenge. */
function playing(key: string, change: Partial<SceneChallenge> = {}, base: SceneState = emptyScenes()): SceneState {
  const def = findChallenge(key)!
  const [step, ...next] = challengePlan(def, 1)
  return {
    ...base,
    active: {
      type: 'investigation',
      final: false,
      showdown: false,
      escape: false,
      challenge: { ...manualChallenge(), key, subject: def.subjects[0] ?? null, step, next, ...change },
    },
  }
}

describe('drawing an investigation challenge', () => {
  it('1d10 picks one of the ten', () => {
    expect(INVESTIGATION_CHALLENGES).toHaveLength(10)
    const keys = Array.from({ length: 10 }, (_, i) =>
      drawChallenge('investigation', LOCATIONS, seq(face(i + 1, 10), 0, 0, 0))!.challenge.key,
    )
    expect(keys).toEqual(['hunt', 'infiltrate', 'tail', 'search', 'stake_out', 'ambush', 'trick', 'ally', 'bribe', 'found'])
  })

  it('a location challenge draws a location; an actor challenge waits for the actor', () => {
    const infiltrate = drawChallenge('investigation', LOCATIONS, seq(face(2, 10), face(2, 2)))!
    expect(infiltrate.challenge).toMatchObject({ subject: 'location', location: 'temple', step: 'check' })
    expect(infiltrate.log).toMatch(/Infiltrate; location: temple/)
    const hunt = drawChallenge('investigation', LOCATIONS, seq(face(1, 10)))!.challenge
    expect(hunt).toMatchObject({ subject: 'actor', location: null, step: 'check' })
    expect(needsActor(hunt)).toBe(true)
  })

  it('1d2 tables set the opening step', () => {
    const search = (d2: number) => drawChallenge('investigation', LOCATIONS, seq(face(4, 10), 0, face(d2, 2)))!.challenge
    expect(search(1)).toMatchObject({ d2: 1, step: 'fight' })
    expect(search(2)).toMatchObject({ d2: 2, step: 'success' })
    const bribe = (d2: number) => drawChallenge('investigation', LOCATIONS, seq(face(9, 10), face(d2, 2)))!.challenge
    expect(bribe(1).step).toBe('conflict')
    expect(bribe(2).step).toBe('bribe')
    const ally = (d2: number) => drawChallenge('investigation', LOCATIONS, seq(face(8, 10), face(d2, 2)))!.challenge
    expect([ally(1).step, ally(2).step]).toEqual(['fight', 'check'])
  })

  it('stake-out picks an actor or a location at random', () => {
    expect(drawChallenge('investigation', LOCATIONS, seq(face(5, 10), face(1, 2)))!.challenge.subject).toBe('actor')
    const loc = drawChallenge('investigation', LOCATIONS, seq(face(5, 10), face(2, 2), face(1, 2)))!.challenge
    expect(loc).toMatchObject({ subject: 'location', location: 'docks' })
  })

  it('without a draw (no list), the player picks Check or Fight', () => {
    const s = startScene({ ...emptyScenes(), clues: 1 }, 'action')
    expect(s.active?.challenge).toEqual(manualChallenge())
  })

  it('startScene with a draw logs the challenge', () => {
    const s = startScene(emptyScenes(), 'investigation', { locations: LOCATIONS, rng: seq(face(6, 10)) })
    expect(s.active?.challenge.key).toBe('ambush')
    expect(s.log.at(-1)).toMatch(/Ambush/)
  })

  it('text fills in the actor and location', () => {
    const def = findChallenge('stake_out')!
    const c = { ...manualChallenge(), key: 'stake_out', subject: 'location' as const, location: 'docks' }
    expect(challengeText(def, c, null, 'Docks')).toMatch(/^Stake out the docks/)
    expect(challengeText(findChallenge('found')!, { ...c, subject: 'actor' }, 'Mara', null)).toMatch(/^Mara, who has a Clue/)
  })
})

describe('playing investigation challenges', () => {
  it('setting the actor logs it', () => {
    const s = setChallengeActor(playing('hunt'), 'n1', 'Mara')
    expect(s.active?.challenge.actorId).toBe('n1')
    expect(s.log.at(-1)).toBe('Actor: Mara')
  })

  it('infiltrate/tail: a failed check becomes a fight; hunt: it does not', () => {
    const s = checkFailedIntoFight(playing('infiltrate'), ['Check: failure'])
    expect(s.active?.challenge.step).toBe('fight')
    expect(s.log).toContain('Check: failure')
    expect(checkFailedIntoFight(playing('hunt'), [])).toEqual(playing('hunt'))
  })

  it('stake-out: the opponent gains 1 VP for the delay, win or lose', () => {
    expect(resolveScene(playing('stake_out'), true, d10(10))).toMatchObject({ heroVp: 1, clues: 1, opponentVp: 1 })
    expect(resolveScene(playing('stake_out'), false, d10(10)).opponentVp).toBe(2)
  })

  it('bribe gone wrong: a nested Conflict scene decides the investigation too', () => {
    const waiting = startNestedConflict(playing('bribe', { actorId: 'n1' }, { ...emptyScenes(), opponentVp: 3 }))
    expect(waiting.active?.type).toBe('conflict')
    expect(waiting.suspended?.challenge.key).toBe('bribe')
    expect(cancelScene(waiting)).toBe(waiting) // can't be called off
    const won = resolveScene(waiting, true, d10(10))
    // Conflict win: hero +1, opponent −1; then Investigation win: hero +1, +1 Clue.
    expect(won).toMatchObject({ heroVp: 2, opponentVp: 2, clues: 1, active: null, suspended: null })
    expect(won.history.map((r) => r.type)).toEqual(['conflict', 'investigation'])
    const lost = resolveScene(waiting, false, d10(10))
    expect(lost).toMatchObject({ heroVp: 0, opponentVp: 5, clues: 0, suspended: null })
  })

  it('bribe: the cost is power rank × T × 10 gp', () => {
    expect(bribeCostCp('comparable', 2)).toBe(6000)
    expect(bribeCostCp('much_weaker', 1)).toBe(1000)
    expect(bribeCostCp('much_stronger', 3)).toBe(15000)
    expect(bribeCostCp(null, 1)).toBe(3000)
  })
})

describe('scene saves', () => {
  it('reads an older save whose challenge was "check"/"fight"', () => {
    const s = readScenes({ active: { type: 'conflict', challenge: 'fight' }, heroVp: 2 })!
    expect(s.active?.challenge).toEqual({ ...manualChallenge(), step: 'fight' })
    expect(s.suspended).toBeNull()
  })

  it('round-trips a drawn challenge and a waiting scene', () => {
    const waiting = startNestedConflict(playing('bribe', { actorId: 'n1', d2: 1 }))
    expect(readScenes(JSON.parse(JSON.stringify(waiting)))).toEqual(waiting)
  })
})
