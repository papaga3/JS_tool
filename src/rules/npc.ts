import {
  DEFAULT_RELATIONSHIP,
  profileTitle,
  type Discussion,
  type Mood,
  type NpcProfile,
  type Relationship,
  type RivalParty,
  type RivalRole,
} from './une'

/**
 * Non-player characters. Generated with UNE (see une.ts) or added by name. Each NPC belongs to one
 * location (`Location.id` from location.ts: a city or a dungeon).
 */
export type NpcRelation = {
  npcId: string
  relationship: Relationship
  /** Their usual mood toward that NPC (UNE rivals: reciprocated). */
  mood: Mood | null
}

export type RivalInfo = {
  /** NPCs generated together as one rival party share this id. */
  groupId: string
  role: RivalRole
  /** Their usual bearing toward the hero. */
  bearing: { demeanor: string; word: string }
}

export type Npc = {
  id: string
  name: string
  /** `city:<id>` or `dungeon:<adventure id>`; see location.ts. */
  locationId: string
  /** Free-text notes the player keeps about this NPC. */
  notes: string
  /** Job title key (`npc/job/*.json`; see jobs.ts). Every NPC gets one when created (user rule). */
  job: string | null
  /** UNE NPC Creator result; null for NPCs added by name only. */
  profile: NpcProfile | null
  /** Long-term relationship toward the hero (player's call; UNE: rarely changes). */
  relationship: Relationship
  /** The last rolled conversation mood, with its log line. */
  lastMood: { mood: Mood; log: string } | null
  /** The last rolled discussion (bearing + focus), with its log line. */
  lastDiscussion: (Discussion & { log: string }) | null
  rival: RivalInfo | null
  /** How this NPC regards other NPCs. */
  relations: NpcRelation[]
}

export type NpcExtras = Partial<Omit<Npc, 'id' | 'name' | 'locationId'>>

export function createNpc(
  name: string,
  locationId: string,
  id: string = crypto.randomUUID(),
  extras: NpcExtras = {},
): Npc {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('An NPC needs a name.')
  return {
    id,
    name: trimmed,
    locationId,
    notes: '',
    job: null,
    profile: null,
    relationship: DEFAULT_RELATIONSHIP,
    lastMood: null,
    lastDiscussion: null,
    rival: null,
    relations: [],
    ...extras,
  }
}

export const npcsAt = (npcs: readonly Npc[], locationId: string | null | undefined): Npc[] =>
  locationId ? npcs.filter((n) => n.locationId === locationId) : []

/** Removes an NPC and every other NPC's relation to it. */
export function removeNpc(npcs: readonly Npc[], id: string): Npc[] {
  return npcs
    .filter((n) => n.id !== id)
    .map((n) => (n.relations.some((r) => r.npcId === id) ? { ...n, relations: n.relations.filter((r) => r.npcId !== id) } : n))
}

/** Applies a change to one NPC; returns the same array when the id is unknown or nothing changed. */
export function updateNpc(npcs: Npc[], id: string, change: Partial<Omit<Npc, 'id'>>): Npc[] {
  let changed = false
  const next = npcs.map((n) => {
    if (n.id !== id) return n
    const updated = { ...n, ...change }
    if ((Object.keys(change) as (keyof typeof change)[]).every((k) => updated[k] === n[k])) return n
    changed = true
    return updated
  })
  return changed ? next : npcs
}

/** A new NPC from a UNE NPC Creator result; the name defaults to the concept ("Inept actor"). */
export function npcFromProfile(
  profile: NpcProfile,
  locationId: string,
  { name, job = null, id }: { name?: string; job?: string | null; id?: string } = {},
): Npc {
  return createNpc(name?.trim() || profileTitle(profile), locationId, id, { profile, job })
}

/**
 * Three NPCs from a rival party: each keeps its role, usual bearing toward the hero and, for every pair,
 * the same relationship and mood toward the other (UNE's example: "each reciprocates in kind").
 */
export function npcsFromRivals(
  party: RivalParty,
  locationId: string,
  {
    names = [],
    jobs = [],
    makeId = () => crypto.randomUUID(),
  }: { names?: readonly string[]; jobs?: readonly (string | null)[]; makeId?: () => string } = {},
): Npc[] {
  const groupId = makeId()
  const ids = party.rivals.map(() => makeId())
  return party.rivals.map((r, i) => {
    const relations: NpcRelation[] = party.pairs
      .filter((p) => p.a === i || p.b === i)
      .map((p) => ({ npcId: ids[p.a === i ? p.b : p.a], relationship: p.relationship, mood: p.mood.mood }))
    return createNpc(names[i]?.trim() || profileTitle(r.profile), locationId, ids[i], {
      profile: r.profile,
      job: jobs[i] ?? null,
      rival: { groupId, role: r.role, bearing: { demeanor: r.bearing.demeanor, word: r.bearing.word } },
      relations,
    })
  })
}
