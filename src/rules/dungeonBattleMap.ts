import { emptyMap, setCell, type BattleMap, type Terrain } from './battleMap'
import { BATTLE_SQUARES_PER_DUNGEON_SQUARE, findRoom, type DungeonRoom, type DungeonState } from './dungeon'
import type { DungeonCategory } from './dungeonData'

/**
 * A fight in a dungeon room happens on a battle map built from the room (user): the room's squares × 5
 * (a dungeon square is 25'), walls around it, a doorway on each side a corridor leaves from, the room's decor
 * as terrain (statues heavy cover, crates partial cover, rubble difficult, pools water). The art (floor, wall,
 * decor sprites) comes with it.
 */

/** Doorway width in battle squares. */
const DOOR = 2

export function roomBattleMap(d: DungeonState, room: DungeonRoom, category: DungeonCategory | undefined): BattleMap {
  const w = room.rect.w * BATTLE_SQUARES_PER_DUNGEON_SQUARE
  const h = room.rect.h * BATTLE_SQUARES_PER_DUNGEON_SQUARE
  let m = emptyMap(w + 2, h + 2)
  const wall = (x: number, y: number) => (m = setCell(m, { x, y }, { terrain: 'wall' }))
  for (let x = 0; x < w + 2; x++) {
    wall(x, 0)
    wall(x, h + 1)
  }
  for (let y = 0; y < h + 2; y++) {
    wall(0, y)
    wall(w + 1, y)
  }
  // Doorways toward each linked room (diagonals open near that corner).
  for (const id of room.links) {
    const other = findRoom(d, id)
    if (!other) continue
    const dx = Math.sign(other.x - room.x)
    const dy = Math.sign(other.y - room.y)
    const open = (x: number, y: number) => (m = setCell(m, { x, y }, { terrain: 'floor' }))
    if (dy !== 0) {
      const y = dy < 0 ? 0 : h + 1
      const x0 = dx === 0 ? Math.floor((w + 2 - DOOR) / 2) : dx < 0 ? 1 : w + 1 - DOOR
      for (let k = 0; k < DOOR; k++) open(x0 + k, y)
    } else if (dx !== 0) {
      const x = dx < 0 ? 0 : w + 1
      const y0 = Math.floor((h + 2 - DOOR) / 2)
      for (let k = 0; k < DOOR; k++) open(x, y0 + k)
    }
  }
  const decor: { x: number; y: number; sprite: string }[] = []
  for (const p of room.decor) {
    const x = p.x + 1
    const y = p.y + 1
    if (x <= 0 || y <= 0 || x > w || y > h) continue
    if (p.terrain === 'water') m = setCell(m, { x, y }, { water: true })
    else if (p.terrain !== 'none') m = setCell(m, { x, y }, { terrain: p.terrain as Terrain })
    decor.push({ x, y, sprite: p.sprite })
  }
  if (room.stairs.length) decor.push({ x: w, y: 1, sprite: `dcss_tiles/dungeon/gateways/stone_stairs_${room.stairs[0].way}.png` })
  return { ...m, art: { floor: category?.floor, wall: category?.wall, decor } }
}
