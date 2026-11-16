import { defaultRng, rollDie, type Rng } from './dice'
import {
  dungeonXpEarned,
  exploredCount,
  findRoom,
  isFullyExplored,
  makeNextRoom,
  roomsWithin,
  totalLocations,
  updateRoom,
  type DungeonRoom,
  type DungeonState,
} from './dungeon'
import {
  emptyContents,
  encounterLoot,
  generateContents,
  rollHazard,
  rollRoomType,
  wanderingEncounter,
  type RoomEncounter,
  type SpawnContext,
} from './dungeonContents'
import type { DungeonData } from './dungeonData'
import { rollHealing } from './healing'

/**
 * An expedition: the hero inside a dungeon, played in **turns of about 10 minutes** (DESIGN_NOTES "Exploration
 * turns"). Each turn: explore a new room (dealing with what is in it), go back through up to 2 explored rooms,
 * search a room for hidden treasure, or give first aid (heals as a potion of healing, once after each fight).
 * After every `noise` turns: 1d6, on a 1 a wandering encounter. The hero leaves by walking out of the entrance
 * (room 1) or by magic (Teleport / Word of Recall); XP is paid when they leave alive.
 */

export type Expedition = {
  dungeonId: string
  /** The room the hero is in (null: at the entrance, before the first room). */
  roomId: string | null
  /** The room the hero came from (a decrepit structure sends them back there). */
  prevRoomId: string | null
  turns: number
  /** Turns since the last wandering check. */
  sinceCheck: number
  /** First aid is possible (once after each fight). */
  firstAid: boolean
  /** The last room had a map clue: treasure in the next room is found without searching. */
  mapClue: boolean
  /** A wandering encounter to deal with, or null. */
  wandering: RoomEncounter | null
  log: string[]
}

export const newExpedition = (dungeonId: string, log: string[] = []): Expedition => ({
  dungeonId,
  roomId: null,
  prevRoomId: null,
  turns: 0,
  sinceCheck: 0,
  firstAid: false,
  mapClue: false,
  wandering: null,
  log,
})

export type TurnContext = { data: DungeonData; heroLevel: number; rng: Rng }

export type StepResult = {
  dungeon: DungeonState
  expedition: Expedition
  /** Turns that passed (the world clock moves TURN_DAYS each). */
  turns: number
  log: string[]
}

const spawnCtx = (d: DungeonState, ctx: TurnContext): SpawnContext => ({ data: ctx.data, threat: d.threat.value, heroLevel: ctx.heroLevel, rng: ctx.rng })

/** What stops the hero from acting now (an unresolved hazard, encounter or wandering foe), or null. */
export function busyProblem(d: DungeonState, e: Expedition): string | null {
  if (e.wandering && !e.wandering.resolved) return 'Deal with the wandering encounter first.'
  const c = findRoom(d, e.roomId)?.contents
  if (c?.hazard && c.hazard.active && !c.hazard.resolved && c.hazard.trigger !== 'treasure' && c.hazard.trigger !== 'feature')
    return `Deal with the hazard first (${c.hazard.name}).`
  if (c?.encounter && !c.encounter.resolved) return 'Deal with the encounter here first.'
  return null
}

/** `n` turns pass; after every `noise` turns, 1d6: on a 1 a wandering encounter (if none is waiting). */
export function passTurns(d: DungeonState, e: Expedition, n: number, ctx: TurnContext): StepResult {
  let dungeon = d
  let exp = e
  const log: string[] = []
  for (let i = 0; i < n; i++) {
    const since = exp.sinceCheck + 1
    if (since < d.noise) {
      exp = { ...exp, turns: exp.turns + 1, sinceCheck: since }
      continue
    }
    const roll = rollDie(6, ctx.rng)
    exp = { ...exp, turns: exp.turns + 1, sinceCheck: 0 }
    if (roll !== 1 || exp.wandering) {
      log.push(`Wandering check 1d6 (${roll}): all quiet.`)
      continue
    }
    const w = wanderingEncounter(dungeon, spawnCtx(dungeon, ctx))
    dungeon = w.dungeon
    exp = { ...exp, wandering: w.encounter }
    log.push(`Wandering check 1d6 (1): something finds you! ${w.encounter.text}`, ...w.encounter.log)
  }
  return { dungeon, expedition: exp, turns: n, log }
}

const withLog = (r: StepResult, before: string[]): StepResult => ({
  ...r,
  log: [...before, ...r.log],
  expedition: { ...r.expedition, log: [...r.expedition.log, ...before, ...r.log] },
})

/** Rooms the hero can explore into: linked rooms not explored yet (secret rooms, rooms to explore again). */
export const unexploredNeighbours = (d: DungeonState, room: DungeonRoom | undefined): DungeonRoom[] =>
  room
    ? [...room.links, ...room.stairs.map((s) => s.to)]
        .map((id) => findRoom(d, id))
        .filter((r): r is DungeonRoom => !!r && !r.explored && !r.collapsed)
    : []

/** Enters a room for the first time (or again after it was lost): rolls its type and contents. */
function enterRoom(d: DungeonState, e: Expedition, room: DungeonRoom, ctx: TurnContext): { dungeon: DungeonState; expedition: Expedition; log: string[] } {
  const log: string[] = []
  let dungeon = d
  if (!room.typeKey) {
    const t = rollRoomType(dungeon, room, ctx.data, ctx.rng)
    dungeon = updateRoom(dungeon, room.id, (r) => ({ ...r, typeKey: t.typeKey, decor: t.decor }))
    log.push(t.log)
  }
  const gen = generateContents(dungeon, room.id, { ...spawnCtx(dungeon, ctx), mapClue: e.mapClue })
  dungeon = updateRoom(gen.dungeon, room.id, (r) => ({ ...r, explored: true, contents: gen.contents }))
  log.push(...gen.contents.log)
  // Row 4: after half the locations are explored, T rises by 1d4 (once).
  const th = dungeon.threat
  if (th.roll === 4 && th.rise === null && exploredCount(dungeon) * 2 >= totalLocations(dungeon)) {
    const rise = rollDie(4, ctx.rng)
    dungeon = { ...dungeon, threat: { ...th, rise, value: th.value + rise } }
    log.push(`A dangerous power stirs: T rises by 1d4 (${rise}) to ${th.value + rise}.`)
  }
  if (isFullyExplored(dungeon) && !dungeon.complete) {
    dungeon = { ...dungeon, complete: true }
    log.push('Every location of this dungeon is explored.')
  }
  return { dungeon, expedition: { ...e, roomId: room.id, prevRoomId: e.roomId, mapClue: false }, log }
}

/**
 * Explore (1 turn): into a linked unexplored room (`targetId`), or a new room rolled from the hero's room.
 * Contents are rolled on entry; then the turn passes (wandering check).
 */
export function explore(d: DungeonState, e: Expedition, ctx: TurnContext, targetId?: string): StepResult {
  const busy = busyProblem(d, e)
  if (busy) throw new Error(busy)
  let dungeon = d
  const log: string[] = []
  let room: DungeonRoom
  if (targetId) {
    const t = unexploredNeighbours(d, findRoom(d, e.roomId)).find((r) => r.id === targetId)
    if (!t) throw new Error('You can’t explore that room from here.')
    room = t
    log.push(`You explore room ${t.n}${t.dead ? ' again' : ''}.`)
  } else {
    const made = makeNextRoom(dungeon, e.roomId, ctx.rng)
    dungeon = made.dungeon
    room = made.room
    log.push(...made.log, `You find room ${room.n}${room.level !== 0 ? ` (level ${room.level})` : ''}.`)
  }
  const entered = enterRoom(dungeon, e, room, ctx)
  log.push(...entered.log)
  return withLog(passTurns(entered.dungeon, entered.expedition, 1, ctx), log)
}

/** Move (1 turn): back to an explored room at most 2 rooms away. */
export function moveTo(d: DungeonState, e: Expedition, targetId: string, ctx: TurnContext): StepResult {
  const busy = busyProblem(d, e)
  if (busy) throw new Error(busy)
  const here = findRoom(d, e.roomId)
  const target = here ? roomsWithin(d, here, 2).find((r) => r.id === targetId) : undefined
  if (!target) throw new Error('That room is more than 2 rooms away.')
  return withLog(passTurns(d, { ...e, roomId: target.id, prevRoomId: e.roomId }, 1, ctx), [`You go to room ${target.n}.`])
}

/** Moving by magic (no turn; the spell slot or scroll is spent by the caller): Misty Step 1, Dimension Door 2, Teleport any. */
export function magicMove(d: DungeonState, e: Expedition, targetId: string, range: number | null, spell: string): Expedition {
  const here = findRoom(d, e.roomId)
  const target = findRoom(d, targetId)
  if (!here || !target || !target.explored || target.collapsed || target.id === here.id) throw new Error('Pick an explored room.')
  if (range !== null && !roomsWithin(d, here, range).some((r) => r.id === targetId)) throw new Error(`${spell} reaches only ${range} room${range === 1 ? '' : 's'} away.`)
  return { ...e, roomId: target.id, prevRoomId: here.id, log: [...e.log, `${spell}: you are in room ${target.n}.`] }
}

/** Search the room for hidden treasure (1 turn). */
export function search(d: DungeonState, e: Expedition, ctx: TurnContext): StepResult {
  const busy = busyProblem(d, e)
  if (busy) throw new Error(busy)
  const room = findRoom(d, e.roomId)
  if (!room) throw new Error('You are not in a room.')
  const t = room.contents?.treasure
  const found = !!t && t.hidden && !t.taken
  const dungeon = found ? updateRoom(d, room.id, (r) => ({ ...r, contents: { ...r.contents!, treasure: { ...t, hidden: false } } })) : d
  return withLog(passTurns(dungeon, e, 1, ctx), [`You search room ${room.n}: ${found ? `hidden treasure! ${t.text}` : 'nothing more.'}`])
}

/** First aid (1 turn): heals as a potion of healing, 1d6+1 through the damage table; once after each fight. */
export function firstAid(d: DungeonState, e: Expedition, ctx: TurnContext): StepResult & { healed: number } {
  const busy = busyProblem(d, e)
  if (busy) throw new Error(busy)
  if (!e.firstAid) throw new Error('First aid only once after each fight.')
  const h = rollHealing('1d6+1', ctx.rng)
  const r = withLog(passTurns(d, { ...e, firstAid: false }, 1, ctx), [`First aid: 1d6+1 (${h.roll.total}) → ${h.healed} HP.`])
  return { ...r, healed: h.healed }
}

/** Takes the room's treasure: its codes go to the sheet; a full trove takes 1d6 turns to gather. */
export function takeTreasure(d: DungeonState, e: Expedition, ctx: TurnContext): StepResult & { codes: string[] } {
  const room = findRoom(d, e.roomId)
  const t = room?.contents?.treasure
  if (!room || !t || t.hidden || t.taken) throw new Error('No treasure to take here.')
  const h = room.contents!.hazard
  if (h && h.active && !h.resolved && h.trigger === 'treasure') throw new Error(`The treasure is trapped (${h.name}): deal with it first.`)
  const dungeon = updateRoom(d, room.id, (r) => ({ ...r, contents: { ...r.contents!, treasure: { ...t, taken: true } } }))
  const lines = [`You take the treasure: ${t.codes.join(', ')}.`]
  if (t.gatherTurns) lines.push(`Gathering it all takes ${t.gatherTurns} turn${t.gatherTurns === 1 ? '' : 's'}.`)
  const r = t.gatherTurns ? passTurns(dungeon, e, t.gatherTurns, ctx) : { dungeon, expedition: e, turns: 0, log: [] }
  return { ...withLog(r, lines), codes: t.codes }
}

/** A hazard's save was rolled (success or failure, after any Defy Death). A failed "leave" sends the hero back. */
export function resolveHazard(d: DungeonState, e: Expedition, saved: boolean, line: string): { dungeon: DungeonState; expedition: Expedition } {
  const room = findRoom(d, e.roomId)
  const h = room?.contents?.hazard
  if (!room || !h) return { dungeon: d, expedition: e }
  let dungeon = updateRoom(d, room.id, (r) => ({ ...r, contents: { ...r.contents!, hazard: { ...h, resolved: true } } }))
  let exp: Expedition = { ...e, log: [...e.log, line] }
  if (!saved && h.leave) {
    // A decrepit structure (user): back to the room they came from; this room is dead, to be explored again.
    dungeon = updateRoom(dungeon, room.id, (r) => ({ ...r, explored: false, dead: true, contents: null, decor: [] }))
    if (dungeon.complete) dungeon = { ...dungeon, complete: false }
    exp = { ...exp, roomId: e.prevRoomId, prevRoomId: null, log: [...exp.log, `The room gives way: you scramble back${e.prevRoomId ? ` to room ${findRoom(d, e.prevRoomId)?.n}` : ' outside'}. Room ${room.n} is a dead room now.`] }
  }
  return { dungeon, expedition: exp }
}

/** A treasure that was a fake (treasure roll 3) or a feature that endangers: a hazard appears in the room now. */
export function addHazardNow(d: DungeonState, roomId: string, rng: Rng = defaultRng): DungeonState {
  const room = findRoom(d, roomId)
  if (!room?.contents) return d
  const h = rollHazard({ encounter: !!room.contents.encounter, treasure: !!room.contents.treasure, feature: !!room.contents.feature }, rng)
  return updateRoom(d, roomId, (r) => ({ ...r, contents: { ...(r.contents ?? emptyContents()), hazard: { ...h, active: true, resolved: false, trigger: 'enter' } } }))
}

/** An encounter ended. Won: it is resolved, first aid becomes possible, its loot is returned. */
export function encounterDone(
  d: DungeonState,
  e: Expedition,
  which: 'room' | 'wandering',
  outcome: 'won' | 'lost' | 'talked',
): { dungeon: DungeonState; expedition: Expedition; loot: string[] } {
  if (which === 'wandering')
    return { dungeon: d, expedition: { ...e, wandering: null, firstAid: outcome === 'won' ? true : e.firstAid }, loot: [] }
  const room = findRoom(d, e.roomId)
  const enc = room?.contents?.encounter
  if (!room || !enc) return { dungeon: d, expedition: e, loot: [] }
  const loot = outcome === 'won' ? encounterLoot(enc) : []
  const dungeon = updateRoom(d, room.id, (r) => ({ ...r, contents: { ...r.contents!, encounter: { ...enc, resolved: outcome !== 'lost' } } }))
  return { dungeon, expedition: { ...e, firstAid: outcome === 'won' ? true : e.firstAid }, loot }
}

/** Can the hero walk out? Only from the entrance (room 1) or before the first room. */
export const canWalkOut = (d: DungeonState, e: Expedition): boolean => e.roomId === null || findRoom(d, e.roomId)?.n === 1

/** Leaving alive: the XP owed for this dungeon (earned − paid), now paid. */
export function leaveDungeon(d: DungeonState): { dungeon: DungeonState; xp: number; log: string } {
  const earned = dungeonXpEarned(d)
  const xp = Math.max(0, earned - d.xpPaid)
  const complete = d.complete || isFullyExplored(d)
  return {
    dungeon: { ...d, xpPaid: Math.max(d.xpPaid, earned), complete },
    xp,
    log: `You leave ${d.name}: ${exploredCount(d)} room${exploredCount(d) === 1 ? '' : 's'} explored in all, +${xp} XP.${complete ? ' The dungeon is fully explored.' : ''}`,
  }
}
