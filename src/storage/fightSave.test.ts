import { describe, expect, it } from 'vitest'
import { createMemoryStore } from './store'
import { FIGHT_SAVE_VERSION, clearFight, loadFight, readFight, saveFight } from './fightSave'
import { startCombat, type HeroCombatant } from '../rules/combat'
import { emptyMap, setCell } from '../rules/battleMap'
import { resolveMonster, spawnMonster } from '../rules/monsters'

const hero: HeroCombatant = { name: 'H', hp: 8, maxHp: 8, armorClass: 15, level: 2, frayDie: '1d8', omniFray: false, attacks: [] }
const goblin = spawnMonster(
  resolveMonster({
    key: 'goblin',
    name: 'Goblin',
    armor_class: 12,
    hit_dice: 1,
    movement: "30' Swim 20'",
    number_appearing: 1,
    morale: 7,
    attacks: ['1 bite +1 1d6'],
    treasure: null,
    description: 'A goblin.',
  }),
  [],
  () => 0,
  'g',
)
const combat = startCombat(hero, [{ instance: goblin }], null, () => 0, {
  map: setCell(emptyMap(14, 14), { x: 3, y: 3 }, { terrain: 'wall', water: true }),
  terrain: 'dungeon',
  size: 'small',
  startFeet: 40,
  hero: { x: 1, y: 7 },
  enemies: { g: { x: 9, y: 7 } },
})

describe('fight save', () => {
  it('round-trips a fight with its battle map, and clears', async () => {
    const store = createMemoryStore()
    await saveFight(store, { key: 'adv:scene3', combat })
    expect(await loadFight(store)).toEqual({ key: 'adv:scene3', combat })
    await clearFight(store)
    expect(await loadFight(store)).toBeNull()
  })

  it('drops damaged or newer saves', () => {
    const wrap = (data: unknown, version = FIGHT_SAVE_VERSION) => ({ version, data })
    expect(readFight(wrap({ key: 'k', combat }, 99))).toBeNull()
    expect(readFight(wrap({ combat }))).toBeNull()
    expect(readFight(wrap({ key: 'k', combat: { ...combat, enemies: [{ id: 'x' }] } }))).toBeNull()
    const broken = { ...combat, field: { ...combat.field!, map: { ...combat.field!.map, cells: [] } } }
    expect(readFight(wrap({ key: 'k', combat: broken }))).toBeNull()
    expect(readFight(wrap({ key: 'k', combat: { ...combat, field: null } }))?.combat.field).toBeNull()
  })
})
