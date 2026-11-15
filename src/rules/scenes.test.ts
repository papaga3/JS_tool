import { describe, expect, it } from 'vitest'
import {
  cancelScene,
  emptyScenes,
  mustPlayShowdown,
  restProblem,
  victoryGrade,
  progressScenes,
  resolveScene,
  restBetweenScenes,
  sceneStartProblem,
  startScene,
  type SceneState,
} from './scenes'
import { resolveUrbanScene, EMPTY_ADVENTURE_STATE, type AdventureState } from './adventure'
import { setupPlot } from './plots'
import { urbanData } from '../data/urbanData'

/** An RNG giving this d10 face. */
const d10 = (face: number) => () => (face - 1) / 10 + 0.01

const play = (s: SceneState, type: Parameters<typeof startScene>[1], success: boolean, face = 10) =>
  resolveScene(startScene(s, type), success, d10(face))

describe('scenes', () => {
  it('investigation win: +1 VP, +1 Clue', () => {
    const s = play(emptyScenes(), 'investigation', true)
    expect(s).toMatchObject({ heroVp: 1, opponentVp: 0, clues: 1, active: null })
  })

  it('a loss gives the opponent 1 VP', () => {
    expect(play(emptyScenes(), 'conflict', false)).toMatchObject({ heroVp: 0, opponentVp: 1 })
  })

  it('conflict win: +1 VP and the opponent loses 1 (never below 0), no progress roll', () => {
    const s = play({ ...emptyScenes(), opponentVp: 3 }, 'conflict', true, 1)
    expect(s).toMatchObject({ heroVp: 1, opponentVp: 2 })
    expect(play(emptyScenes(), 'conflict', true).opponentVp).toBe(0)
    expect(progressScenes(s)).toBe(0)
  })

  it('action needs a Clue, spends it, and a win gives 2 VP', () => {
    expect(sceneStartProblem(emptyScenes(), 'action')).toMatch(/Clue/)
    const started = startScene({ ...emptyScenes(), clues: 1 }, 'action')
    expect(started.clues).toBe(0)
    expect(resolveScene(started, true, d10(10))).toMatchObject({ heroVp: 2 })
  })

  it('calling off an action refunds its Clue', () => {
    const s = cancelScene(startScene({ ...emptyScenes(), clues: 1 }, 'action'))
    expect(s).toMatchObject({ clues: 1, active: null })
  })

  it('opponent progress: 1d10 ≤ investigation+action scenes taken (this one included)', () => {
    // First investigation: count 1. A 1 gains, a 2 doesn't.
    expect(play(emptyScenes(), 'investigation', true, 1).opponentVp).toBe(1)
    expect(play(emptyScenes(), 'investigation', true, 2).opponentVp).toBe(0)
    // Conflicts don't count.
    let s = play(emptyScenes(), 'conflict', true)
    s = play(s, 'investigation', false, 2)
    expect(s.opponentVp).toBe(1) // only the loss
    s = play(s, 'investigation', true, 2) // count 2 now
    expect(s.opponentVp).toBe(2)
  })

  it('the opponent wins at 10 VP', () => {
    const s = play({ ...emptyScenes(), opponentVp: 9 }, 'conflict', false)
    expect(s.outcome).toBe('lost')
    expect(sceneStartProblem(s, 'investigation')).toMatch(/decided/)
  })

  it('hero at 10: only the final Action (no Clue needed); win → won, loss → normal loss, try again', () => {
    const at10 = play({ ...emptyScenes(), heroVp: 9 }, 'investigation', true)
    expect(at10.heroVp).toBe(10)
    expect(sceneStartProblem(at10, 'investigation')).toMatch(/final/)
    expect(sceneStartProblem({ ...at10, clues: 0 }, 'action')).toBeNull()
    const started = startScene({ ...at10, clues: 0 }, 'action')
    expect(started.active).toMatchObject({ type: 'action', final: true, showdown: false })
    expect(resolveScene(started, true, d10(1)).outcome).toBe('won')
    const lost = resolveScene(started, false, d10(10))
    expect(lost).toMatchObject({ outcome: null, heroVp: 10, opponentVp: 1 })
    expect(startScene(lost, 'action').active?.final).toBe(true)
  })

  it('resting gives the opponent 1 VP and can make them win', () => {
    expect(restBetweenScenes(emptyScenes())).toMatchObject({ opponentVp: 1, rests: 1 })
    expect(restBetweenScenes({ ...emptyScenes(), opponentVp: 9 }).outcome).toBe('lost')
    const busy = startScene(emptyScenes(), 'conflict')
    expect(restBetweenScenes(busy)).toBe(busy)
  })
})

describe('showdown and result grade', () => {
  it('VP never go above 10', () => {
    const s = resolveScene(startScene({ ...emptyScenes(), heroVp: 9, clues: 1 }, 'action'), true, d10(10))
    expect(s.heroVp).toBe(10)
  })

  it('both at 10 after a scene → showdown (no Clue, no rest); win → Pyrrhic victory, loss → Pyrrhic for the opponent', () => {
    // Hero at 9, opponent at 9: the hero wins an investigation (→10), the progress roll gives the opponent 10.
    const tied = play({ ...emptyScenes(), heroVp: 9, opponentVp: 9 }, 'investigation', true, 1)
    expect(tied).toMatchObject({ heroVp: 10, opponentVp: 10, outcome: null })
    expect(mustPlayShowdown(tied)).toBe(true)
    expect(restProblem(tied)).toMatch(/showdown/)
    expect(sceneStartProblem(tied, 'conflict')).toMatch(/showdown/)
    const started = startScene({ ...tied, clues: 0 }, 'action')
    expect(started.active).toMatchObject({ type: 'action', final: true, showdown: true })
    const won = resolveScene(started, true, d10(1))
    expect(won).toMatchObject({ outcome: 'won', heroVp: 10, opponentVp: 10 })
    expect(victoryGrade(won)).toBe('pyrrhic_victory')
    const lost = resolveScene(started, false, d10(1))
    expect(lost).toMatchObject({ outcome: 'lost', heroVp: 10, opponentVp: 10 })
    expect(victoryGrade(lost)).toBe('pyrrhic_loss')
  })

  it('failing the final scene into a tie also leads to a showdown', () => {
    const s = resolveScene(startScene({ ...emptyScenes(), heroVp: 10, opponentVp: 9 }, 'action'), false, d10(10))
    expect(s).toMatchObject({ opponentVp: 10, outcome: null })
    expect(mustPlayShowdown(s)).toBe(true)
  })

  it('grades by hero VP − opponent VP', () => {
    const won = (opp: number) => resolveScene(startScene({ ...emptyScenes(), heroVp: 10, opponentVp: opp }, 'action'), true, d10(10))
    expect(victoryGrade(won(5))).toBe('total_victory')
    expect(victoryGrade(won(6))).toBe('partial_victory')
    expect(victoryGrade(won(9))).toBe('partial_victory')
    const lost = (hero: number) => play({ ...emptyScenes(), heroVp: hero, opponentVp: 9 }, 'conflict', false)
    expect(victoryGrade(lost(9))).toBe('partial_loss')
    expect(victoryGrade(lost(6))).toBe('partial_loss')
    expect(victoryGrade(lost(5))).toBe('total_loss')
    expect(victoryGrade(emptyScenes())).toBeNull()
  })
})

describe('resolveUrbanScene', () => {
  const data = urbanData()
  const stateWith = (scenes: SceneState): AdventureState => ({
    ...EMPTY_ADVENTURE_STATE,
    current: {
      id: 'a',
      type: 'urban',
      threat: 1,
      threatChoice: 'level',
      heroLevel: 1,
      startedAt: '',
      plot: setupPlot('kidnapping', data),
      scenes,
    },
  })

  it('a won investigation reveals the plot', () => {
    const s = stateWith(startScene(emptyScenes(), 'investigation'))
    const next = resolveUrbanScene(s, true, data, d10(10))
    expect(next.current?.plot?.investigated).toBe(true)
    expect(next.current?.plot?.slots.every((sl) => !sl.hidden)).toBe(true)
  })

  it('a lost investigation or a won conflict reveals nothing', () => {
    expect(resolveUrbanScene(stateWith(startScene(emptyScenes(), 'investigation')), false, data, d10(10)).current?.plot?.investigated).toBe(false)
    expect(resolveUrbanScene(stateWith(startScene(emptyScenes(), 'conflict')), true, data, d10(10)).current?.plot?.investigated).toBe(false)
  })
})
