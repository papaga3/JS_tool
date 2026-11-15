import { defaultRng, rollDie, type Rng } from './dice'
import { EVENT_GROUPS, type EventGroup } from './terrains'
import { SEASONS, type Season } from './travel'

/**
 * Wilderness events (DESIGN_NOTES "Events"): when the event threshold triggers, roll 1d6 (odd: a **weather**
 * event for the season; even: a **terrain** event for the hex's event group), then a d12 on that table.
 * The tables are data: the user's private SH transcription (gitignored `ref/sh/wilderness_events.json`) when
 * present, otherwise our original placeholder (`src/data/wilderness/events_placeholder.json`). Each entry has
 * text and structured effects, applied by the app (EventPanel). Difficulty of saves / checks: 9 + ⌊T/2⌋.
 */

export const EVENT_DIE = 12

export type EventEffect =
  | { type: 'damage'; dice: string; cause?: string }
  | { type: 'hull_damage'; dice: string }
  | { type: 'lose_food'; dice: string }
  | { type: 'lose_mount' }
  | { type: 'lose_item' }
  | { type: 'no_move'; days: string }
  | { type: 'random_move'; moves: string }
  | { type: 'back_move' }
  | { type: 'forage_or_damage'; penalty: number; dice: string; cause: string }
  | { type: 'save_or'; then: EventEffect[] }
  | { type: 'check_or'; check?: string; dm_may_change?: boolean; then: EventEffect[] }
  | { type: 'encounter'; ambush?: boolean; friendly?: boolean; if_move?: boolean; check?: string; reward_food?: string }
  | { type: 'choice'; options: EventEffect[][] }
  | { type: 'blind'; days: string }
  | { type: 'status'; effect: string; days: string }
  | { type: 'dungeon_feature' }
  | { type: 'ship_cargo'; percent: number }
  | { type: 'unresolved'; reason: string }

export type EventEntry = { roll: number; text: string; effects: EventEffect[] }

export type EventTables = {
  weather: Record<Season, EventEntry[]>
  terrain: Record<EventGroup, EventEntry[]>
}

const EFFECT_TYPES = [
  'damage',
  'hull_damage',
  'lose_food',
  'lose_mount',
  'lose_item',
  'no_move',
  'random_move',
  'back_move',
  'forage_or_damage',
  'save_or',
  'check_or',
  'encounter',
  'choice',
  'blind',
  'status',
  'dungeon_feature',
  'ship_cargo',
  'unresolved',
] as const

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function checkEffects(list: unknown, where: string): EventEffect[] {
  if (!Array.isArray(list)) throw new Error(`${where}: "effects" must be a list`)
  for (const e of list) {
    if (!isObject(e) || !(EFFECT_TYPES as readonly unknown[]).includes(e.type))
      throw new Error(`${where}: unknown effect ${JSON.stringify(e)}`)
    if (e.type === 'save_or' || e.type === 'check_or') checkEffects(e.then, where)
    if (e.type === 'choice') {
      if (!Array.isArray(e.options)) throw new Error(`${where}: "choice" needs "options"`)
      for (const o of e.options) checkEffects(o, where)
    }
  }
  return list as EventEffect[]
}

function checkTable(v: unknown, where: string): EventEntry[] {
  if (!Array.isArray(v) || v.length !== EVENT_DIE) throw new Error(`${where}: needs ${EVENT_DIE} entries`)
  return v.map((e, n) => {
    if (!isObject(e) || typeof e.text !== 'string') throw new Error(`${where} #${n + 1}: needs "text"`)
    return { roll: n + 1, text: e.text, effects: checkEffects(e.effects, `${where} #${n + 1}`) }
  })
}

/** Checks a tables file (private or placeholder). Throws with the table name on bad data. */
export function resolveEventTables(raw: unknown): EventTables {
  if (!isObject(raw) || !isObject(raw.weather) || !isObject(raw.terrain)) throw new Error('event tables need "weather" and "terrain"')
  const w = raw.weather
  const t = raw.terrain
  return {
    weather: Object.fromEntries(SEASONS.map((s) => [s, checkTable(w[s], `weather.${s}`)])) as Record<Season, EventEntry[]>,
    terrain: Object.fromEntries(EVENT_GROUPS.map((g) => [g, checkTable(t[g], `terrain.${g}`)])) as Record<EventGroup, EventEntry[]>,
  }
}

export type RolledEvent = { kind: 'weather' | 'terrain'; entry: EventEntry; log: string }

/** 1d6 (odd: weather for the season, even: terrain for the group), then d12. */
export function rollEvent(tables: EventTables, season: Season, group: EventGroup, rng: Rng = defaultRng): RolledEvent {
  const kindRoll = rollDie(6, rng)
  const kind = kindRoll % 2 === 1 ? 'weather' : 'terrain'
  const d12 = rollDie(EVENT_DIE, rng)
  const entry = (kind === 'weather' ? tables.weather[season] : tables.terrain[group])[d12 - 1]
  return { kind, entry, log: `Event: 1d6 (${kindRoll}) → ${kind}; d12 (${d12}): ${entry.text}.` }
}

/** The usual difficulty of a check or save against an event: 9 + ⌊T/2⌋ (user). */
export const eventDifficulty = (threat: number): number => 9 + Math.floor(Math.max(1, threat) / 2)

/** Resolves "T" in event dice ("Td6" at T 4 → "4d6"); a count below 1 counts as 1. */
export function threatDice(dice: string, threat: number): string {
  return dice.replace(/^T/, String(Math.max(1, Math.floor(threat))))
}

/** A short description of an effect, for choice buttons and logs. */
export function describeEffect(e: EventEffect): string {
  switch (e.type) {
    case 'damage':
      return `take ${e.dice} damage`
    case 'hull_damage':
      return `${e.dice} hull damage`
    case 'lose_food':
      return `lose ${e.dice} days of food`
    case 'lose_mount':
      return 'lose a mount'
    case 'lose_item':
      return 'lose a non-magic item'
    case 'no_move':
      return e.days === '1' ? "can't move today" : `can't move for ${e.days} days`
    case 'random_move':
      return e.moves === '1' ? 'next move is random' : `next ${e.moves} moves are random`
    case 'back_move':
      return 'next move is back'
    case 'blind':
      return 'blind for a day'
    case 'status':
      return `${e.effect} for ${e.days} days`
    default:
      return e.type.replace(/_/g, ' ')
  }
}
