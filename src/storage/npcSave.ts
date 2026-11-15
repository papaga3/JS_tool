import type { Npc, NpcRelation, RivalInfo } from '../rules/npc'
import {
  DEFAULT_RELATIONSHIP,
  isMood,
  isPowerLevel,
  isRelationship,
  isRivalRole,
  type Motivation,
  type NpcProfile,
} from '../rules/une'
import type { SaveStore } from './store'

/** Saving NPCs: every NPC in every location, in slot `npcs`. */
export const NPC_SLOT = 'npcs'
/** 2: UNE fields (profile, relationship, last mood/discussion, rival info, relations) and job. v1 NPCs get defaults. */
export const NPC_SAVE_VERSION = 2

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown): v is string => typeof v === 'string'

function readProfile(v: unknown): NpcProfile | null {
  if (!isObject(v) || !str(v.modifier) || !str(v.noun)) return null
  const motivations = (Array.isArray(v.motivations) ? v.motivations : []).filter(
    (m): m is Motivation => isObject(m) && str(m.verb) && str(m.noun),
  )
  return {
    modifier: v.modifier,
    noun: v.noun,
    power: isPowerLevel(v.power) ? v.power : null,
    motivations: motivations.map(({ verb, noun }) => ({ verb, noun })),
  }
}

function readRival(v: unknown): RivalInfo | null {
  if (!isObject(v) || !str(v.groupId) || !isRivalRole(v.role) || !isObject(v.bearing)) return null
  const { demeanor, word } = v.bearing
  if (!str(demeanor) || !str(word)) return null
  return { groupId: v.groupId, role: v.role, bearing: { demeanor, word } }
}

function readRelation(v: unknown): NpcRelation | null {
  if (!isObject(v) || !str(v.npcId) || !isRelationship(v.relationship)) return null
  return { npcId: v.npcId, relationship: v.relationship, mood: isMood(v.mood) ? v.mood : null }
}

function readNpc(v: unknown): Npc | null {
  if (!isObject(v)) return null
  const { id, name, locationId, notes, lastMood, lastDiscussion } = v
  if (!str(id) || !str(name) || !name.trim() || !str(locationId)) return null
  return {
    id,
    name,
    locationId,
    notes: str(notes) ? notes : '',
    job: str(v.job) && v.job ? v.job : null,
    profile: readProfile(v.profile),
    relationship: isRelationship(v.relationship) ? v.relationship : DEFAULT_RELATIONSHIP,
    lastMood: isObject(lastMood) && isMood(lastMood.mood) && str(lastMood.log) ? { mood: lastMood.mood, log: lastMood.log } : null,
    lastDiscussion:
      isObject(lastDiscussion) &&
      str(lastDiscussion.demeanor) &&
      str(lastDiscussion.word) &&
      str(lastDiscussion.focus) &&
      str(lastDiscussion.log)
        ? {
            demeanor: lastDiscussion.demeanor,
            word: lastDiscussion.word,
            focus: lastDiscussion.focus,
            log: lastDiscussion.log,
          }
        : null,
    rival: readRival(v.rival),
    relations: (Array.isArray(v.relations) ? v.relations : [])
      .map(readRelation)
      .filter((r): r is NpcRelation => r !== null),
  }
}

/** Turns stored data into NPCs, dropping damaged entries. Null if there is nothing usable. */
export function readNpcs(stored: unknown): Npc[] | null {
  if (!isObject(stored) || typeof stored.version !== 'number' || stored.version > NPC_SAVE_VERSION) return null
  if (!isObject(stored.data) || !Array.isArray(stored.data.npcs)) return null
  const npcs = stored.data.npcs.map(readNpc).filter((n): n is Npc => n !== null)
  // Relations to NPCs that didn't survive the load are dropped.
  const ids = new Set(npcs.map((n) => n.id))
  return npcs.map((n) =>
    n.relations.every((r) => ids.has(r.npcId)) ? n : { ...n, relations: n.relations.filter((r) => ids.has(r.npcId)) },
  )
}

export async function loadNpcs(store: SaveStore): Promise<Npc[] | null> {
  return readNpcs(await store.load(NPC_SLOT))
}

export async function saveNpcs(store: SaveStore, npcs: Npc[]): Promise<void> {
  await store.save(NPC_SLOT, { version: NPC_SAVE_VERSION, savedAt: new Date().toISOString(), data: { npcs } })
}
