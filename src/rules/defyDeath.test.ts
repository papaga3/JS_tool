import { describe, expect, it } from 'vitest'
import { defyDeathDice, defyDeathDie, rollDefyDeath } from './defyDeath'
import { beginAdventure, EMPTY_ADVENTURE_STATE, finishAdventure, recordDefyDeath, type AdventureState } from './adventure'
import { readAdventureState } from '../storage/adventureSave'

const seq = (...values: number[]) => {
  let i = 0
  return () => values[i++ % values.length]
}
const face = (f: number, sides: number) => (f - 1) / sides + 0.001

describe('Defy Death', () => {
  it('the die grows with each use: d4, d6, d8, d10, d12 (max)', () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(defyDeathDie)).toEqual([4, 6, 8, 10, 12, 12, 12])
    expect(defyDeathDice(3, 1)).toBe('3d6')
  })

  it('one die per level, each through the damage table; survive → success with less HP', () => {
    // level 3, d4: faces 1, 4, 2 → 0 + 1 + 1 = 2 damage; 5 HP → 3
    const r = rollDefyDeath(3, 0, 5, seq(face(1, 4), face(4, 4), face(2, 4)))
    expect(r).toMatchObject({ dice: '3d4', faces: [1, 4, 2], damage: 2, success: true, hp: 3 })
    expect(r.log).toBe('Defy Death: 3d4 (1, 4, 2) → 2 damage; you survive with 3 HP: success.')
  })

  it('bigger dice hurt more: a d10 face of 10 deals 4', () => {
    expect(rollDefyDeath(1, 3, 9, seq(face(10, 10)))).toMatchObject({ dice: '1d10', damage: 4, hp: 5, success: true })
  })

  it('damage that would kill → it fails, and HP is set to 1', () => {
    expect(rollDefyDeath(2, 0, 2, seq(face(3, 4)))).toMatchObject({ damage: 2, success: false, hp: 1 })
  })

  it('the count is kept per adventure: it resets when the adventure ends (completed or abandoned), and is saved', () => {
    const running: AdventureState = {
      ...EMPTY_ADVENTURE_STATE,
      current: { id: 'a', type: 'dungeon', threat: 1, threatChoice: 'level', heroLevel: 1, startedAt: '' },
    }
    const twice = recordDefyDeath(recordDefyDeath(running))
    expect(twice.defyDeathCount).toBe(2)
    const saved = readAdventureState(JSON.parse(JSON.stringify({ version: 2, data: twice })))!
    expect(saved.defyDeathCount).toBe(2)
    expect(finishAdventure(twice, { completed: false }).defyDeathCount).toBe(0)
    expect(finishAdventure(twice, { completed: true }).defyDeathCount).toBe(0)
    expect(readAdventureState({ version: 2, data: { cities: [] } })!.defyDeathCount).toBe(0)
  })

  it('only during an adventure; a new adventure starts with a fresh die', () => {
    expect(recordDefyDeath(EMPTY_ADVENTURE_STATE)).toBe(EMPTY_ADVENTURE_STATE)
    const leftover = { ...EMPTY_ADVENTURE_STATE, defyDeathCount: 3 }
    const started = beginAdventure(leftover, {
      id: 'b', type: 'dungeon', threat: 1, threatChoice: 'level', heroLevel: 1, startedAt: '',
    })
    expect(started.defyDeathCount).toBe(0)
  })
})
