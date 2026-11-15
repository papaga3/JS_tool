import { describe, expect, it } from 'vitest'
import { createMemoryStore } from './store'
import { loadNpcs, readNpcs, saveNpcs } from './npcSave'
import { createNpc } from '../rules/npc'

describe('NPC save', () => {
  it('round-trips UNE fields', async () => {
    const store = createMemoryStore()
    const a = createNpc('Stoker', 'city:c1', 'a', {
      job: 'noble',
      profile: { modifier: 'refined', noun: 'master', power: 'slightly_stronger', motivations: [{ verb: 'execute', noun: 'spirits' }] },
      relationship: 'distrustful',
      lastMood: { mood: 'cautious', log: 'Mood: cautious' },
      lastDiscussion: { demeanor: 'knowing', word: 'telling', focus: 'allies', log: 'x' },
      rival: { groupId: 'g', role: 'leader', bearing: { demeanor: 'knowing', word: 'telling' } },
      relations: [{ npcId: 'b', relationship: 'peaceful', mood: 'helpful' }],
    })
    const b = createNpc('Mirz', 'city:c1', 'b')
    await saveNpcs(store, [a, b])
    expect(await loadNpcs(store)).toEqual([a, b])
  })
  it('reads version 1 (name only) with defaults, and drops junk and dangling relations', () => {
    const npcs = readNpcs({
      version: 1,
      data: {
        npcs: [
          { id: 'x', name: 'Old Tam', locationId: 'city:c1', notes: 'hi' },
          'junk',
          { id: 'y', name: 'Vel', locationId: 'city:c1', relationship: 'loathed', relations: [{ npcId: 'gone', relationship: 'hated' }] },
        ],
      },
    })
    expect(npcs).toEqual([createNpc('Old Tam', 'city:c1', 'x', { notes: 'hi' }), createNpc('Vel', 'city:c1', 'y')])
    expect(readNpcs({ version: 99, data: { npcs: [] } })).toBeNull()
  })
})
