import { defaultRng, rollDie, weightedPick, type Rng } from './dice'
import { DENIZEN_ROLES, type DecorTerrain, type DenizenRole, type DungeonData, type StairsWay } from './dungeonData'
import { allMonsters, hitDiceCount, type Monster } from './monsters'
import { findTerrain, monsterTerrainKey } from './terrains'
import { rollThreatDice } from './threat'
import type { RoomContents } from './dungeonContents'

/**
 * Dungeon adventures (DESIGN_NOTES "Dungeon adventures"). Pure: the dungeon's state, its creation rolls (type,
 * size and wings, denizens, threat, noisiness) and the layout of its rooms on a slot grid with levels.
 * - A dungeon belongs to a world-map hex and **persists between expeditions**; each expedition is an adventure.
 * - **Rooms sit on a slot grid**, one room per slot; a room is a 2–4 × 2–4 rectangle inside its 4 × 4 slot,
 *   with a 1-square corridor gap between slots. A dungeon square is 25' (5 battle-map squares).
 * - **Next room:** 1d10 from the room the hero explores from: 1–8 = NW, N, NE, E, SE, S, SW, W (north up);
 *   9–10 = the free neighbour that keeps the level most compact. An occupied slot: the two rooms are joined,
 *   then 1 in 6 a stairs to another level (up / down by the dungeon type), otherwise roll again.
 * - **Wings** are their own levels; when a wing's room quota is used, its last room gets the stairs to the next
 *   wing. Generation stops when every wing's quota is reached (secret rooms add 1 each).
 */

/** One exploration turn: about 10 minutes of the world clock. */
export const TURN_DAYS = 1 / 144
/** An occupied direction: 1 in this many → stairs to another level (user: 1 in 6). */
export const STAIRS_CHANCE = 6
/** Squares per slot side (the largest room). */
export const SLOT_SQUARES = 4
/** Smallest room side (user: 2). */
export const ROOM_MIN_SQUARES = 2
/** Slot side plus the corridor gap. */
export const SLOT_PITCH = SLOT_SQUARES + 1
/** A dungeon square is 25' × 25' (user): 5 × 5 battle squares. */
export const DUNGEON_SQUARE_FEET = 25
export const BATTLE_SQUARES_PER_DUNGEON_SQUARE = 5

export const DIRECTIONS = [
  { key: 'NW', dx: -1, dy: -1 },
  { key: 'N', dx: 0, dy: -1 },
  { key: 'NE', dx: 1, dy: -1 },
  { key: 'E', dx: 1, dy: 0 },
  { key: 'SE', dx: 1, dy: 1 },
  { key: 'S', dx: 0, dy: 1 },
  { key: 'SW', dx: -1, dy: 1 },
  { key: 'W', dx: -1, dy: 0 },
] as const
export type Direction = (typeof DIRECTIONS)[number]['key']

/** A decor object in a room, in battle squares from the room's top-left inner corner. */
export type PlacedDecor = { x: number; y: number; sprite: string; terrain: DecorTerrain }

export type RoomRect = { x: number; y: number; w: number; h: number }

export type DungeonRoom = {
  id: string
  /** Creation order, from 1 (room 1 is the entrance). */
  n: number
  wing: number
  level: number
  /** Slot coordinates on its level (x east, y south). */
  x: number
  y: number
  /** The room inside its slot, in dungeon squares. */
  rect: RoomRect
  /** Room type (dungeon/room/), rolled when first entered; kept when re-explored. */
  typeKey: string | null
  explored: boolean
  /** Lost its contents (a decrepit structure): empty when re-explored. */
  dead: boolean
  /** Fell in: impassable. */
  collapsed: boolean
  /** Reached through a secret door or a chasm: it can't lead to another secret place. */
  secret: boolean
  /** Rooms joined by a corridor (same level). */
  links: string[]
  /** Stairs to a room on another level. */
  stairs: { to: string; way: 'up' | 'down' }[]
  contents: RoomContents | null
  decor: PlacedDecor[]
}

export type Wing = {
  /** Rooms this wing gets. */
  quota: number
  /** Rooms made so far. */
  made: number
  /** The room holding the stairs to the next wing (set when the quota is used), or null. */
  stairsRoom: string | null
}

export type DungeonThreat = {
  /** The 2d6 threat-adjustment roll. */
  roll: number
  /** The dungeon's T now (fixed when first entered, then only raised by rows 4 and 5). */
  value: number
  /** Row 4: rose by 1d4 after half the locations were explored (null until then). */
  rise: number | null
  /** Row 5: the 1d4 rolled on the second expedition (null until then). */
  laterBonus: number | null
  log: string
}

/**
 * A dungeon's goal (a hook for a future quest system): the **unique boss** when the dungeon has no other goal,
 * or an external goal (`quest`) set by that system. Found by the goal roll as rooms are explored.
 */
export type DungeonGoal = { kind: 'unique_boss' } | { kind: 'quest'; id: string; label: string }
export type GoalState = {
  goal: DungeonGoal
  /** The room where it was found, or null. */
  roomId: string | null
  /** The last-room 1d2 said it isn't here. */
  absent: boolean
}

export type DungeonState = {
  /** The world hex key (one dungeon per hex). */
  id: string
  name: string
  /** The hex's terrain key (terrain monsters). */
  terrain: string
  category: string
  typeKey: string
  /** Way of extra levels (from the dungeon type; "either" is rolled each time). */
  stairs: StairsWay
  wings: Wing[]
  /** Denizen keys (1–3). */
  denizens: string[]
  /** Roles met so far per denizen ("every role appears at least once"). */
  seenRoles: Record<string, DenizenRole[]>
  /**
   * The BFRPG monster key of each denizen role, picked at creation (`pickRoleMonsters`): denizen key → role → key.
   * Roles without one use the generic role stats. Absent in dungeons saved before 2026-11-16: the denizen list's
   * own monster keys apply there.
   */
  roleMonsters?: Record<string, Partial<Record<DenizenRole, string>>>
  threat: DungeonThreat
  /** Turns between wandering checks (⌊2d6 ÷ 2⌋: 1–6, mostly 2–4). */
  noise: number
  rooms: DungeonRoom[]
  /** Secret rooms and chasm places added (each adds 1 to the size). */
  extraRooms: number
  /** Expeditions started. */
  expeditions: number
  /** XP already paid for this dungeon (by rooms explored). */
  xpPaid: number
  complete: boolean
  goal: GoalState
  /** A feature gave the boss's habits away: a free surprise round in the next boss encounter. */
  bossSurprise: boolean
  /** Creation rolls, for display. */
  log: string[]
}

// ---------------------------------------------------------------- creation

/** The dungeon's T from the 2d6 threat adjustment (L = hero level), for its first expedition. */
export function rollDungeonThreat(level: number, rng: Rng = defaultRng): DungeonThreat {
  const L = Math.max(1, Math.floor(level))
  const a = rollDie(6, rng)
  const b = rollDie(6, rng)
  const roll = a + b
  let value = L
  let why: string
  if (roll === 2) {
    const x = rollDie(4, rng)
    const y = rollDie(4, rng)
    value = Math.max(1, L + x - y)
    why = `level ${L} + (1d4 ${x} − 1d4 ${y})`
  } else if (roll === 3) {
    value = Math.max(1, L - 1)
    why = `its dangers were overblown: level ${L} − 1`
  } else if (roll === 4) why = `level ${L}; something worse waits deeper (T rises by 1d4 after half the locations)`
  else if (roll === 5) why = `level ${L}; they will send for help (later expeditions: T + 1d4)`
  else if (roll <= 10) why = `level ${L}, as expected`
  else {
    const x = rollDie(4, rng)
    value = L + x + 2
    why = `much worse than expected: level ${L} + 1d4 (${x}) + 2`
  }
  return { roll, value, rise: null, laterBonus: null, log: `Threat 2d6 (${a}+${b}) = ${roll}: T ${value} (${why}).` }
}

/** Noisiness: turns between wandering checks, ⌊2d6 ÷ 2⌋ (1–6, mostly 2–4; Claude's curve, user: bell 1–6). */
export function rollNoise(rng: Rng = defaultRng): { noise: number; log: string } {
  const a = rollDie(6, rng)
  const b = rollDie(6, rng)
  const noise = Math.floor((a + b) / 2)
  return { noise, log: `Noisiness ⌊2d6 (${a}+${b}) ÷ 2⌋ = ${noise}: a wandering check every ${noise} turn${noise === 1 ? '' : 's'}.` }
}

/** Number of denizen types: small sizes (rows 1–3) 1; otherwise ≤ 12 locations 1, 13–24 2, 25+ 3 (Claude). */
export function denizenTypeCount(small: boolean, totalLocations: number): number {
  if (small || totalLocations <= 12) return 1
  return totalLocations <= 24 ? 2 : 3
}

const monsterHd = (m: Monster): number => Math.max(1, hitDiceCount(m.hitDice))

/**
 * Picks a BFRPG monster for each denizen role that has an `avg_hd` (dungeon/role/): HD from avg_hd − 1 to
 * avg_hd + 1 (whole HD, "1/2" counts as 1), **monsters of the hex's terrain first** (any monster when the terrain
 * has none in range), weighted by frequency, and not one already picked for another role of the same denizen
 * when another fits (user, 2026-11-16).
 */
export function pickRoleMonsters(
  terrainKey: string,
  data: DungeonData,
  rng: Rng = defaultRng,
  monsters: readonly Monster[] = allMonsters(),
): { picks: Partial<Record<DenizenRole, string>>; log: string } {
  const t = findTerrain(terrainKey)
  const tKey = t ? monsterTerrainKey(t) : terrainKey
  const picks: Partial<Record<DenizenRole, string>> = {}
  const parts: string[] = []
  for (const role of DENIZEN_ROLES) {
    const avg = role === 'civilian' ? undefined : data.roleIndex.get(role)?.avg_hd
    if (avg === undefined) continue
    const inRange = monsters.filter((m) => monsterHd(m) >= avg - 1 && monsterHd(m) <= avg + 1)
    const local = inRange.filter((m) => m.terrains.includes(tKey))
    const pool = local.length ? local : inRange
    const used = new Set(Object.values(picks))
    const fresh = pool.filter((m) => !used.has(m.key))
    const m = weightedPick((fresh.length ? fresh : pool).map((x) => ({ item: x, weight: x.frequency ?? 1 })), rng)
    if (!m) continue
    picks[role] = m.key
    parts.push(`${role} ${m.name} (HD ${m.hitDice}${local.length ? '' : ', not of this land'})`)
  }
  return { picks, log: parts.join(', ') }
}

export type CreateInput = { id: string; name: string; terrain: string; heroLevel: number }

/** Rolls a new dungeon: type, size (wings), denizens, threat and noisiness. No rooms yet. */
export function createDungeon(input: CreateInput, data: DungeonData, rng: Rng = defaultRng): DungeonState {
  const log: string[] = []
  const d10 = rollDie(10, rng)
  const category = data.categories.find((c) => d10 >= c.d10[0] && d10 <= c.d10[1])!
  const types = data.types.filter((t) => t.category === category.key)
  const tRoll = rollDie(types.length, rng)
  const type = types[tRoll - 1]
  log.push(`Type: d10 (${d10}) ${category.name}, d${types.length} (${tRoll}) ${type.name}.`)

  const sRoll = rollDie(12, rng)
  const size = data.sizes[sRoll - 1]
  const parts = Math.max(1, rollThreatDice(size.parts, 1, rng)?.total ?? 1)
  const wings: Wing[] = Array.from({ length: parts }, () => ({
    quota: Math.max(1, rollThreatDice(size.locations, 1, rng)?.total ?? 1),
    made: 0,
    stairsRoom: null,
  }))
  const total = wings.reduce((s, w) => s + w.quota, 0)
  log.push(
    `Size: d12 (${sRoll}) ${parts > 1 ? `${size.parts} wings of ${size.locations}` : size.locations} locations → ` +
      (parts > 1 ? `${wings.map((w) => w.quota).join(' + ')} = ${total}` : `${total}`) +
      ` location${total === 1 ? '' : 's'}.`,
  )

  const count = Math.min(data.denizens.length, denizenTypeCount(!!size.small, total))
  const denizens: string[] = []
  const rolls: string[] = []
  while (denizens.length < count) {
    const r = rollDie(data.denizens.length, rng)
    const d = data.denizens[r - 1]
    if (denizens.includes(d.key)) {
      rolls.push(`${r} again, rerolled`)
      continue
    }
    denizens.push(d.key)
    rolls.push(`${r} ${d.name}`)
  }
  log.push(`Denizens (d${data.denizens.length}): ${rolls.join('; ')}.`)
  const roleMonsters: Record<string, Partial<Record<DenizenRole, string>>> = {}
  for (const k of denizens) {
    const p = pickRoleMonsters(input.terrain, data, rng)
    roleMonsters[k] = p.picks
    if (p.log) log.push(`${data.denizens.find((x) => x.key === k)?.name ?? k}: ${p.log}.`)
  }

  const threat = rollDungeonThreat(input.heroLevel, rng)
  log.push(threat.log)
  const noise = rollNoise(rng)
  log.push(noise.log)

  return {
    id: input.id,
    name: input.name,
    terrain: input.terrain,
    category: category.key,
    typeKey: type.key,
    stairs: type.stairs,
    wings,
    denizens,
    seenRoles: Object.fromEntries(denizens.map((k) => [k, []])),
    roleMonsters,
    threat,
    noise: noise.noise,
    rooms: [],
    extraRooms: 0,
    expeditions: 0,
    xpPaid: 0,
    complete: false,
    goal: { goal: { kind: 'unique_boss' }, roomId: null, absent: false },
    bossSurprise: false,
    log,
  }
}

/** A new expedition: row 5 rolls its 1d4 once, on the second expedition (user). */
export function startExpedition(d: DungeonState, rng: Rng = defaultRng): { dungeon: DungeonState; log: string[] } {
  const n = d.expeditions + 1
  let threat = d.threat
  const log = [`Expedition ${n} into ${d.name}.`]
  if (threat.roll === 5 && n >= 2 && threat.laterBonus === null) {
    const bonus = rollDie(4, rng)
    threat = { ...threat, laterBonus: bonus, value: threat.value + bonus }
    log.push(`They sent for help: T + 1d4 (${bonus}) = ${threat.value}.`)
  }
  log.push(`Threat T ${threat.value}.`)
  return { dungeon: { ...d, expeditions: n, threat }, log }
}

// ---------------------------------------------------------------- queries

export const totalLocations = (d: DungeonState): number => d.wings.reduce((s, w) => s + w.quota, 0) + d.extraRooms
export const exploredCount = (d: DungeonState): number => d.rooms.filter((r) => r.explored).length
export const findRoom = (d: DungeonState, id: string | null | undefined): DungeonRoom | undefined =>
  id ? d.rooms.find((r) => r.id === id) : undefined
export const roomAt = (d: DungeonState, level: number, x: number, y: number): DungeonRoom | undefined =>
  d.rooms.find((r) => r.level === level && r.x === x && r.y === y)
export const levelsOf = (d: DungeonState): number[] => [...new Set(d.rooms.map((r) => r.level))].sort((a, b) => b - a)
/** Every room has been made and explored. */
export const isFullyExplored = (d: DungeonState): boolean =>
  d.rooms.length > 0 && d.rooms.length >= totalLocations(d) && d.rooms.every((r) => r.explored || r.collapsed)

/** Rooms reachable in one step: corridors and stairs, not into collapsed rooms. */
export function neighbours(d: DungeonState, room: DungeonRoom): DungeonRoom[] {
  const ids = [...room.links, ...room.stairs.map((s) => s.to)]
  return ids.map((id) => findRoom(d, id)).filter((r): r is DungeonRoom => !!r && !r.collapsed)
}

/** Explored rooms within `steps` moves of a room (not the room itself). */
export function roomsWithin(d: DungeonState, from: DungeonRoom, steps: number): DungeonRoom[] {
  const seen = new Map<string, number>([[from.id, 0]])
  let frontier = [from]
  for (let s = 1; s <= steps; s++) {
    const next: DungeonRoom[] = []
    for (const r of frontier)
      for (const n of neighbours(d, r))
        if (!seen.has(n.id) && n.explored) {
          seen.set(n.id, s)
          next.push(n)
        }
    frontier = next
  }
  return d.rooms.filter((r) => r.id !== from.id && seen.has(r.id))
}

// ---------------------------------------------------------------- layout

const linkRooms = (rooms: DungeonRoom[], a: string, b: string): DungeonRoom[] =>
  rooms.map((r) =>
    r.id === a && !r.links.includes(b)
      ? { ...r, links: [...r.links, b] }
      : r.id === b && !r.links.includes(a)
        ? { ...r, links: [...r.links, a] }
        : r,
  )

/** A random room rectangle (2–4 × 2–4 squares) inside its 4 × 4 slot. */
export function rollRoomRect(rng: Rng = defaultRng): RoomRect {
  const w = ROOM_MIN_SQUARES - 1 + rollDie(SLOT_SQUARES - ROOM_MIN_SQUARES + 1, rng)
  const h = ROOM_MIN_SQUARES - 1 + rollDie(SLOT_SQUARES - ROOM_MIN_SQUARES + 1, rng)
  return { x: rollDie(SLOT_SQUARES - w + 1, rng) - 1, y: rollDie(SLOT_SQUARES - h + 1, rng) - 1, w, h }
}

const newRoom = (d: DungeonState, wing: number, level: number, x: number, y: number, rng: Rng, secret = false): DungeonRoom => ({
  id: `r${d.rooms.length + 1}`,
  n: d.rooms.length + 1,
  wing,
  level,
  x,
  y,
  rect: rollRoomRect(rng),
  typeKey: null,
  explored: false,
  dead: false,
  collapsed: false,
  secret,
  links: [],
  stairs: [],
  contents: null,
  decor: [],
})

/** Bounding box size of a level's rooms plus one more slot: [area, width + height]. */
function spread(rooms: readonly DungeonRoom[], x: number, y: number): [number, number] {
  const xs = [...rooms.map((r) => r.x), x]
  const ys = [...rooms.map((r) => r.y), y]
  const w = Math.max(...xs) - Math.min(...xs) + 1
  const h = Math.max(...ys) - Math.min(...ys) + 1
  return [w * h, w + h]
}

/** The free neighbour slot of a room that keeps its level most compact (ties at random), or null. */
export function compactDirection(d: DungeonState, from: DungeonRoom, rng: Rng = defaultRng): Direction | null {
  const level = d.rooms.filter((r) => r.level === from.level)
  let best: Direction[] = []
  let bestScore: [number, number] | null = null
  for (const dir of DIRECTIONS) {
    const x = from.x + dir.dx
    const y = from.y + dir.dy
    if (roomAt(d, from.level, x, y)) continue
    const s = spread(level, x, y)
    if (!bestScore || s[0] < bestScore[0] || (s[0] === bestScore[0] && s[1] < bestScore[1])) {
      best = [dir.key]
      bestScore = s
    } else if (s[0] === bestScore[0] && s[1] === bestScore[1]) best.push(dir.key)
  }
  return best.length ? best[rollDie(best.length, rng) - 1] : null
}

/** The level an extra stairs leads to: one step up or down, past levels used by other wings. */
function stairsLevel(d: DungeonState, from: DungeonRoom, way: 'up' | 'down'): number {
  const step = way === 'up' ? 1 : -1
  let level = from.level + step
  while (d.rooms.some((r) => r.level === level && r.wing !== from.wing)) level += step
  return level
}

/** A fresh level for a new wing, beyond every level in the dungeon's direction. */
function wingLevel(d: DungeonState, way: 'up' | 'down'): number {
  const levels = d.rooms.map((r) => r.level)
  return way === 'up' ? Math.max(0, ...levels) + 1 : Math.min(0, ...levels) - 1
}

const pickWay = (d: DungeonState, rng: Rng): 'up' | 'down' =>
  d.stairs === 'either' ? (rollDie(2, rng) === 1 ? 'up' : 'down') : d.stairs

/** Can a new room be made from this room? Null if yes, else why not. */
export function exploreProblem(d: DungeonState, from: DungeonRoom | null): string | null {
  if (d.rooms.length >= totalLocations(d)) return 'Every location of this dungeon has been found.'
  if (!from) return d.rooms.length ? 'You must be inside the dungeon.' : null
  if (from.collapsed) return 'This room has collapsed.'
  const wing = d.wings[from.wing]
  if (wing && wing.made >= wing.quota) {
    if (from.wing + 1 >= d.wings.length) return 'This wing has no more rooms.'
    if (wing.stairsRoom !== from.id) return 'This wing has no more rooms; its stairs to the next wing is elsewhere.'
    if (d.wings[from.wing + 1].made > 0) return 'The next wing has been entered already.'
  }
  return null
}

export type NewRoomResult = { dungeon: DungeonState; room: DungeonRoom; log: string[] }

/**
 * Makes the next room from the room the hero explores from (null: the entrance). Rolls the direction (1d10),
 * joins an occupied slot and rolls again or takes stairs (1 in 6). Throws if `exploreProblem` says no.
 */
export function makeNextRoom(d: DungeonState, fromId: string | null, rng: Rng = defaultRng): NewRoomResult {
  const from = findRoom(d, fromId) ?? null
  const problem = exploreProblem(d, from)
  if (problem) throw new Error(problem)
  const log: string[] = []
  const add = (dd: DungeonState, room: DungeonRoom, linkFrom: DungeonRoom | null, viaStairs: 'up' | 'down' | null): NewRoomResult => {
    let rooms = [...dd.rooms, room]
    if (linkFrom && !viaStairs) rooms = linkRooms(rooms, linkFrom.id, room.id)
    if (linkFrom && viaStairs) {
      const back = viaStairs === 'up' ? 'down' : 'up'
      rooms = rooms.map((r) =>
        r.id === linkFrom.id ? { ...r, stairs: [...r.stairs, { to: room.id, way: viaStairs }] } : r.id === room.id ? { ...r, stairs: [{ to: linkFrom.id, way: back }] } : r,
      )
    }
    const wings = dd.wings.map((w, i) => (i === room.wing && !room.secret ? { ...w, made: w.made + 1 } : w))
    const wing = wings[room.wing]
    if (!room.secret && wing.made >= wing.quota && room.wing + 1 < wings.length) {
      wings[room.wing] = { ...wing, stairsRoom: room.id }
      log.push(`Room ${room.n} is the last of this wing: stairs lead on to the next wing.`)
    }
    return { dungeon: { ...dd, rooms, wings }, room: rooms.find((r) => r.id === room.id)!, log }
  }

  // The entrance.
  if (!from) return add(d, newRoom(d, 0, 0, 0, 0, rng), null, null)

  // Into the next wing: down (or up) its stairs to a fresh level.
  const wing = d.wings[from.wing]
  if (wing.made >= wing.quota && from.wing + 1 < d.wings.length && wing.stairsRoom === from.id) {
    const way = pickWay(d, rng)
    const room = newRoom(d, from.wing + 1, wingLevel(d, way), 0, 0, rng)
    log.push(`You take the stairs ${way} into wing ${from.wing + 2}.`)
    return add(d, room, from, way)
  }

  let dd = d
  const wingIndex = from.wing
  for (let tries = 0; tries < 30; tries++) {
    const r = rollDie(10, rng)
    let dir: Direction | null = r <= 8 ? DIRECTIONS[r - 1].key : compactDirection(dd, findRoom(dd, from.id)!, rng)
    if (r > 8) log.push(`Direction 1d10 (${r}): the most compact way${dir ? `, ${dir}` : ' (none free)'}.`)
    else log.push(`Direction 1d10 (${r}): ${dir}.`)
    if (!dir) dir = DIRECTIONS[0].key
    const step = DIRECTIONS.find((x) => x.key === dir)!
    const x = from.x + step.dx
    const y = from.y + step.dy
    const there = roomAt(dd, from.level, x, y)
    if (!there) return add(dd, newRoom(dd, wingIndex, from.level, x, y, rng), from, null)
    if (!there.collapsed && !findRoom(dd, from.id)!.links.includes(there.id)) {
      dd = { ...dd, rooms: linkRooms(dd.rooms, from.id, there.id) }
      log.push(`Room ${there.n} is already there: a passage joins it.`)
    } else log.push(`Room ${there.n} is already there.`)
    const s = rollDie(STAIRS_CHANCE, rng)
    if (s === 1 || tries === 29) {
      const way = pickWay(dd, rng)
      const level = stairsLevel(dd, from, way)
      let sx = from.x
      const sy = from.y
      for (let k = 0; roomAt(dd, level, sx, sy) && k < 50; k++) sx += 1
      log.push(`1d${STAIRS_CHANCE} (${s}): stairs lead ${way} to level ${level}.`)
      return add(dd, newRoom(dd, wingIndex, level, sx, sy, rng), from, way)
    }
    log.push(`1d${STAIRS_CHANCE} (${s}): roll again.`)
  }
  throw new Error('No place for a new room')
}

/**
 * A secret room (or a chasm's new place) next to a room: +1 to the dungeon's size (user). A secret place can't
 * lead to another one. Null if it can't be added.
 */
export function addSecretRoom(d: DungeonState, fromId: string, rng: Rng = defaultRng): NewRoomResult | null {
  const from = findRoom(d, fromId)
  if (!from || from.secret) return null
  const free = DIRECTIONS.filter((dir) => !roomAt(d, from.level, from.x + dir.dx, from.y + dir.dy))
  const extra = { ...d, extraRooms: d.extraRooms + 1 }
  if (free.length) {
    const dir = free[rollDie(free.length, rng) - 1]
    const room = newRoom(extra, from.wing, from.level, from.x + dir.dx, from.y + dir.dy, rng, true)
    const rooms = linkRooms([...extra.rooms, room], from.id, room.id)
    return { dungeon: { ...extra, rooms }, room: rooms.find((r) => r.id === room.id)!, log: [`A hidden way leads ${dir.key}.`] }
  }
  const way = pickWay(d, rng)
  const level = stairsLevel(d, from, way)
  const room = newRoom(extra, from.wing, level, from.x, from.y, rng, true)
  const back = way === 'up' ? 'down' : 'up'
  const rooms = [...extra.rooms, { ...room, stairs: [{ to: from.id, way: back as 'up' | 'down' }] }].map((r) =>
    r.id === from.id ? { ...r, stairs: [...r.stairs, { to: room.id, way }] } : r,
  )
  return { dungeon: { ...extra, rooms }, room: rooms.find((r) => r.id === room.id)!, log: [`A hidden way leads ${way}.`] }
}

/** 1d6 (or `count`) rooms nearest this one on its level collapse: impassable, their contents lost (user). */
export function collapseNear(d: DungeonState, fromId: string, count: number): { dungeon: DungeonState; log: string } {
  const from = findRoom(d, fromId)
  if (!from) return { dungeon: d, log: '' }
  const dist = (r: DungeonRoom) => Math.max(Math.abs(r.x - from.x), Math.abs(r.y - from.y))
  const near = d.rooms
    .filter((r) => r.level === from.level && r.id !== from.id && !r.collapsed)
    .sort((a, b) => dist(a) - dist(b) || a.n - b.n)
    .slice(0, count)
  const ids = new Set(near.map((r) => r.id))
  const rooms = d.rooms.map((r) => (ids.has(r.id) ? { ...r, collapsed: true, contents: null } : r))
  return {
    dungeon: { ...d, rooms },
    log: near.length ? `Collapsed: room${near.length === 1 ? '' : 's'} ${near.map((r) => r.n).join(', ')}.` : 'Nothing else is near enough to fall.',
  }
}

/** Replaces one room. */
export const updateRoom = (d: DungeonState, id: string, change: (r: DungeonRoom) => DungeonRoom): DungeonState => ({
  ...d,
  rooms: d.rooms.map((r) => (r.id === id ? change(r) : r)),
})

// ---------------------------------------------------------------- XP and goal

/**
 * XP earned by a dungeon so far (user): ⌊explored ÷ 10⌋, or 1 when it is fully explored and that is 0. Each
 * expedition pays the difference from what was already paid, when the hero leaves alive.
 */
export function dungeonXpEarned(d: DungeonState): number {
  const byRooms = Math.floor(exploredCount(d) / 10)
  return byRooms === 0 && isFullyExplored(d) ? 1 : byRooms
}

/**
 * The goal roll for the k-th explored room (user): d20 + bonus ≥ 20, the bonus being +1 per room explored after
 * half the dungeon's rooms. In the last room without a find: 1d2, 2 = it is here, 1 = it isn't in this dungeon.
 */
export function rollGoal(
  d: DungeonState,
  explored: number,
  isLast: boolean,
  rng: Rng = defaultRng,
): { found: boolean; absent: boolean; log: string } {
  const total = d.wings.reduce((s, w) => s + w.quota, 0)
  const half = Math.floor(total / 2)
  const bonus = explored > half ? explored - half : 0
  const roll = rollDie(20, rng)
  const what = d.goal.goal.kind === 'quest' ? d.goal.goal.label : 'the dungeon’s master'
  if (roll + bonus >= 20) return { found: true, absent: false, log: `Goal d20 (${roll})${bonus ? ` + ${bonus}` : ''}: ${what} is here!` }
  if (!isLast) return { found: false, absent: false, log: `Goal d20 (${roll})${bonus ? ` + ${bonus}` : ''}: not here.` }
  const last = rollDie(2, rng)
  return last === 2
    ? { found: true, absent: false, log: `Goal: last room, 1d2 (2): ${what} is here!` }
    : { found: false, absent: true, log: `Goal: last room, 1d2 (1): ${what} isn't in this dungeon.` }
}
