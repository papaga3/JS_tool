import { describe, expect, it } from 'vitest'
import { ACTION_CHALLENGES, rollFightDifficulty } from './challenges'
import { chooseApproach, emptyScenes, ensureFightDifficulty, startScene, type SceneState } from './scenes'
import { EMPTY_ADVENTURE_STATE, updateScenes, type AdventureState } from './adventure'
import { readScenes } from '../storage/sceneSave'

const LOCATIONS = [{ key: 'docks', name: 'Docks' }]
const seq = (...values: number[]) => {
  let i = 0
  return () => values[i++ % values.length]
}
const face = (f: number, sides: number) => (f - 1) / sides + 0.001

/** An Action scene (the hero has a Clue) with challenge n of 1d10. */
const action = (n: number, d2 = 1): SceneState =>
  startScene({ ...emptyScenes(), clues: 1 }, 'action', { locations: LOCATIONS, rng: seq(face(n, 10), face(d2, 2)) })

describe('action challenges', () => {
  it('1d10 picks one of the ten', () => {
    expect(ACTION_CHALLENGES).toHaveLength(10)
    expect(Array.from({ length: 10 }, (_, i) => action(i + 1).active!.challenge.key)).toEqual([
      'turn_traitor',
      'safe_house',
      'expose',
      'best_warriors',
      'plunder',
      'destroy_information',
      'rally',
      'guide_out',
      'outside_authority',
      'sabotage_tool',
    ])
  })

  it('shapes: fight-then-check tables, check-or-fight on failure, new-only and target actors', () => {
    expect(action(2, 1).active!.challenge).toMatchObject({ subject: null, step: 'fight', next: ['check'] })
    expect(action(2, 2).active!.challenge).toMatchObject({ step: 'check', next: [] })
    expect(action(8, 1).active!.challenge).toMatchObject({ subject: 'actor', step: 'fight', next: ['check'] })
    expect(ACTION_CHALLENGES[0]).toMatchObject({ fightOnCheckFail: true })
    expect(ACTION_CHALLENGES[5]).toMatchObject({ fightOnCheckFail: true })
    expect(ACTION_CHALLENGES[7]).toMatchObject({ suggestTarget: true })
    expect(ACTION_CHALLENGES[8]).toMatchObject({ newActorOnly: true })
  })

  it('plunder: the player picks a check at DC +2 or a fight', () => {
    const s = action(5)
    expect(s.active!.challenge.step).toBe('choice')
    expect(chooseApproach(s, 'check').active!.challenge).toMatchObject({ step: 'check', checkDcBonus: 2 })
    expect(chooseApproach(s, 'fight').active!.challenge).toMatchObject({ step: 'fight', checkDcBonus: 0 })
    expect(chooseApproach(action(1), 'fight')).toEqual(action(1)) // only on a choice step
  })
})

describe('fight difficulty: 1d8 + T/2', () => {
  it('rolls 1d8 + ⌊T/2⌋ + bonus', () => {
    expect(rollFightDifficulty(5, 0, seq(face(4, 8)))).toEqual({ total: 6, log: 'Fight difficulty: 1d8 (4) + 2 = 6' })
    expect(rollFightDifficulty(1, 1, seq(face(8, 8))).total).toBe(9)
  })

  it('is rolled once, when a fight comes up; best warriors add +1', () => {
    const warriors = ensureFightDifficulty(action(4), 4, seq(face(3, 8)))
    expect(warriors.active!.challenge.fightDifficulty).toBe(3 + 2 + 1)
    expect(ensureFightDifficulty(warriors, 4, seq(face(8, 8)))).toBe(warriors)
    expect(ensureFightDifficulty(action(3), 4).active!.challenge.fightDifficulty).toBeNull() // a check
  })

  it('updateScenes rolls it after any change that brings up a fight', () => {
    const state: AdventureState = {
      ...EMPTY_ADVENTURE_STATE,
      current: { id: 'a', type: 'urban', threat: 2, threatChoice: 'level', heroLevel: 1, startedAt: '', scenes: action(5) },
    }
    const next = updateScenes(state, (sc) => chooseApproach(sc, 'fight'), seq(face(5, 8)))
    expect(next.current!.scenes!.active!.challenge.fightDifficulty).toBe(6)
    expect(next.current!.scenes!.log.at(-1)).toBe('Fight difficulty: 1d8 (5) + 1 = 6')
  })

  it('is saved', () => {
    const s = ensureFightDifficulty(chooseApproach(action(5), 'fight'), 2, seq(0))
    expect(readScenes(JSON.parse(JSON.stringify(s)))).toEqual(s)
  })
})
