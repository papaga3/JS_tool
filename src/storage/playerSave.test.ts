import { describe, expect, it } from 'vitest'
import { createMemoryStore } from './store'
import { loadPlayer, readPlayer, savePlayer } from './playerSave'
import type { Player } from '../game/player'

describe('player save', () => {
  it('saves potion/spell/manual effects with origin and duration, but not encumbrance', async () => {
    const store = createMemoryStore()
    const player: Player = {
      statusEffects: [
        { id: '1', key: 'invisible', name: 'invisible', source: 'potion', origin: 'potion of invisibility', duration: { amount: 9, unit: 'turn' } },
        { id: '3', key: 'blessed', name: 'blessed', source: 'spell', origin: 'Bless', duration: { amount: 7, unit: 'minute' }, casterLevel: 7 },
        { id: '2', key: 'encumbered', name: 'encumbered', source: 'encumbrance' },
      ],
    }
    await savePlayer(store, player)
    expect(await loadPlayer(store)).toEqual({ statusEffects: [player.statusEffects[0], player.statusEffects[1]] })
  })
  it('reads version-1 saves: turns become a duration in turns', () => {
    const p = readPlayer({ version: 1, data: { statusEffects: [{ id: 'a', key: 'flying', source: 'potion', turns: 8 }] } })
    expect(p?.statusEffects[0].duration).toEqual({ amount: 8, unit: 'turn' })
  })
  it('drops effects that no longer exist and tolerates junk', () => {
    expect(
      readPlayer({
        version: 1,
        data: { statusEffects: [{ id: 'x', key: 'gone', source: 'potion' }, 'junk', { id: 'y', key: 'flying', source: 'potion' }] },
      })?.statusEffects.map((e) => e.key),
    ).toEqual(['flying'])
    expect(readPlayer(null)).toBeNull()
    expect(readPlayer({ version: 99, data: {} })).toBeNull()
  })
})
