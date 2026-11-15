import { describe, expect, it } from 'vitest'
import { challengeDc, fightLossHp, rollCheckChallenge, rollFightLoss } from './challenges'
import { chooseApproach, chooseChallenge, emptyScenes, resolveScene, restProblem, sceneStartProblem, startScene } from './scenes'

/** An RNG returning these values in turn (each die: floor(v × sides) + 1). */
const seq = (...values: number[]) => {
  let i = 0
  return () => values[i++ % values.length]
}

describe('challenges', () => {
  it('DC = 9 + T/2 rounded down', () => {
    expect([1, 2, 3, 4, 5, 10].map(challengeDc)).toEqual([9, 10, 10, 11, 11, 14])
  })

  it('a check rolls 2d8 + modifiers vs the DC', () => {
    // 2d8 = 5 + 5 = 10, +1 = 11 vs 11 → success
    const hit = rollCheckChallenge('investigation_roll', 11, [{ source: 'intelligence', amount: 1 }], seq(0.5))
    expect(hit.result).toMatchObject({ total: 11, success: true })
    expect(hit.log).toMatch(/^Check: investigation roll/)
    expect(rollCheckChallenge('investigation_roll', 12, [], seq(0.5)).result.success).toBe(false)
    expect(() => rollCheckChallenge('nope', 10, [])).toThrow()
  })

  it('a lost fight: a DEX save success flees', () => {
    const r = rollFightLoss(9, [], seq(0.99)) // 8 + 8 = 16
    expect(r.outcome).toBe('fled')
    expect(r.save.roll.key).toBe('dexterity_save')
  })

  it('a failed save: 1d2 → left for dead (1) or captured (2)', () => {
    expect(rollFightLoss(17, [], seq(0, 0, 0)).outcome).toBe('left_for_dead')
    expect(rollFightLoss(17, [], seq(0, 0, 0.9)).outcome).toBe('captured')
  })

  it('HP after a lost fight', () => {
    expect(fightLossHp('left_for_dead', 12)).toBe(1)
    expect(fightLossHp('captured', 9)).toBe(4)
    expect(fightLossHp('captured', 1)).toBe(1)
    expect(fightLossHp('captured', null)).toBeNull()
    expect(fightLossHp('fled', 12)).toBeNull()
  })
})

describe('captured hero', () => {
  const d10 = (face: number) => () => (face - 1) / 10 + 0.01
  const capturedState = () =>
    resolveScene(chooseChallenge(startScene(emptyScenes(), 'conflict'), 'fight'), false, d10(10), {
      notes: ['Fight lost.'],
      captured: true,
    })

  it('a capture forces an escape Action scene (no Clue), blocks rest; the scene is still lost', () => {
    const s = capturedState()
    expect(s).toMatchObject({ captured: true, opponentVp: 1 })
    expect(s.log).toContain('Challenge: Fight')
    expect(s.log).toContain('Fight lost.')
    expect(sceneStartProblem(s, 'investigation')).toMatch(/captured/)
    expect(sceneStartProblem(s, 'action')).toBeNull()
    expect(restProblem(s)).toMatch(/captured/)
    const escape = startScene(s, 'action')
    expect(escape.active).toMatchObject({ type: 'action', escape: true })
    expect(escape.clues).toBe(0)
  })

  it('the escape scene always offers a check at DC +2 or a fight, even with a draw', () => {
    const escape = startScene(capturedState(), 'action', { locations: [], rng: () => 0 })
    expect(escape.active!.challenge).toMatchObject({ key: 'escape', step: 'choice' })
    expect(chooseApproach(escape, 'check').active!.challenge).toMatchObject({ step: 'check', checkDcBonus: 2 })
    expect(chooseApproach(escape, 'fight').active!.challenge).toMatchObject({ step: 'fight', checkDcBonus: 0 })
  })

  it('winning the escape frees the hero with the normal Action VP; losing keeps them captured', () => {
    const escape = startScene(capturedState(), 'action')
    expect(resolveScene(escape, true, d10(10))).toMatchObject({ captured: false, heroVp: 2 })
    expect(resolveScene(escape, false, d10(10))).toMatchObject({ captured: true, opponentVp: 2 })
  })

  it('calling off an escape scene refunds nothing', () => {
    const escape = startScene({ ...capturedState(), clues: 1 }, 'action')
    expect(escape.clues).toBe(1)
  })
})
