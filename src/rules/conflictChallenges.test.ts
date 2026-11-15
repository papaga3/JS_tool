import { describe, expect, it } from 'vitest'
import { CONFLICT_CHALLENGES, SCENE_CHALLENGES } from './challenges'
import { advanceChallenge, emptyScenes, resolveScene, startScene, type SceneState } from './scenes'
import { EMPTY_ADVENTURE_STATE, resolveUrbanScene, type AdventureState } from './adventure'
import { raisePowerLevel } from './une'
import { urbanData } from '../data/urbanData'

const LOCATIONS = [{ key: 'docks', name: 'Docks' }]
const seq = (...values: number[]) => {
  let i = 0
  return () => values[i++ % values.length]
}
const face = (f: number, sides: number) => (f - 1) / sides + 0.001

const conflict = (n: number, d2 = 1): SceneState =>
  startScene(emptyScenes(), 'conflict', { locations: LOCATIONS, rng: seq(face(n, 10), face(d2, 2)) })

describe('challenge lists', () => {
  it('every challenge has exactly one of steps / d2Steps, and 1d2 tables have their text', () => {
    for (const def of Object.values(SCENE_CHALLENGES).flat()) {
      expect(!!def.steps !== !!def.d2Steps, def.key).toBe(true)
      if (def.d2Steps) expect(def.d2Text, def.key).toHaveLength(2)
    }
  })
})

describe('conflict challenges', () => {
  it('1d10 picks one of the ten', () => {
    expect(CONFLICT_CHALLENGES).toHaveLength(10)
    const keys = Array.from({ length: 10 }, (_, i) => conflict(i + 1).active!.challenge.key)
    expect(keys).toEqual([
      'minion',
      'intimidate',
      'support',
      'sabotage',
      'ambushed',
      'discredit',
      'betrayal',
      'outmaneuver',
      'favor',
      'outsider',
    ])
  })

  it('challenges without an actor or location have no subject', () => {
    expect(conflict(1).active!.challenge).toMatchObject({ subject: null, step: 'fight', next: [] })
    expect(conflict(5).active!.challenge).toMatchObject({ subject: 'location', location: 'docks' })
  })

  it('sabotage: 1d2 = 1 → fight, then check; 1d2 = 2 → check only', () => {
    const guarded = conflict(4, 1)
    expect(guarded.active!.challenge).toMatchObject({ d2: 1, step: 'fight', next: ['check'] })
    const afterFight = advanceChallenge(guarded, ['Fight won.'])
    expect(afterFight.active!.challenge).toMatchObject({ step: 'check', next: [] })
    expect(afterFight.log.slice(-2)).toEqual(['Fight won.', 'Next: Check'])
    expect(advanceChallenge(afterFight, [])).toBe(afterFight) // nothing left to advance to
    expect(conflict(4, 2).active!.challenge).toMatchObject({ step: 'check', next: [] })
  })

  it('favor: same shape, and the outsider is always a new NPC', () => {
    expect(conflict(9, 1).active!.challenge).toMatchObject({ step: 'fight', next: ['check'] })
    expect(CONFLICT_CHALLENGES[9]).toMatchObject({ key: 'outsider', newActorOnly: true })
    expect(CONFLICT_CHALLENGES[8]).toMatchObject({ key: 'favor', powerUpOnSuccess: true })
  })

  it('a power level rises one step, capped', () => {
    expect(raisePowerLevel('comparable')).toBe('slightly_stronger')
    expect(raisePowerLevel('much_stronger')).toBe('much_stronger')
    expect(raisePowerLevel(null)).toBe('slightly_stronger')
  })

})

describe('outmaneuver: heat after the challenge', () => {
  const data = urbanData()
  const stateWith = (scenes: SceneState): AdventureState => ({
    ...EMPTY_ADVENTURE_STATE,
    cities: [{ id: 'c', name: 'Port', heat: 2, baseHeat: 0 }],
    currentCityId: 'c',
    current: { id: 'a', type: 'urban', threat: 1, threatChoice: 'level', heroLevel: 1, startedAt: '', cityId: 'c', scenes },
  })

  it('1d2 = 1 raises the city heat by 1 (win or lose); 2 does nothing', () => {
    const s = stateWith(conflict(8))
    const hot = resolveUrbanScene(s, false, data, seq(face(1, 2)))
    expect(hot.cities[0].heat).toBe(3)
    expect(hot.current!.scenes!.log.join(' ')).toMatch(/Heat: 1d2 = 1: Port heat \+1/)
    expect(resolveUrbanScene(s, true, data, seq(face(2, 2))).cities[0].heat).toBe(2)
  })

  it('other challenges leave the heat alone', () => {
    expect(resolveUrbanScene(stateWith(conflict(1)), true, data, seq(face(1, 2))).cities[0].heat).toBe(2)
  })

  it('the scene result still applies', () => {
    const r = resolveScene(conflict(8), true, seq(0.5))
    expect(r).toMatchObject({ heroVp: 1 })
  })
})
