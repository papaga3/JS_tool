import { findClass, spellSlots } from './classes'
import { defaultRng, rollDice, rollDie, weightedPick, type Rng } from './dice'
import {
  exploredCount,
  findRoom,
  rollGoal,
  totalLocations,
  BATTLE_SQUARES_PER_DUNGEON_SQUARE,
  type DungeonRoom,
  type DungeonState,
  type PlacedDecor,
} from './dungeon'
import {
  DENIZEN_ROLES,
  type Denizen,
  type DenizenRole,
  type DungeonData,
  type FeatureLine,
  type FeatureNature,
  type SpecialAbility,
  type SpecificFeature,
  type StatRole,
} from './dungeonData'
import { formatMoney } from './money'
import {
  allMonsters,
  findMonster,
  hitDiceCount,
  resolveMonster,
  rollNumberAppearing,
  spawnMonster,
  treasureRange,
  type Monster,
  type MonsterInstance,
} from './monsters'
import { allSpells, classSpellLevel } from './spells'
import { findTerrain, monsterTerrainKey } from './terrains'
import { rollThreatDice, threatValue } from './threat'
import { rollFoeSpells } from './urbanFight'
import { allWeapons } from './weapons'
import { encounterCandidates } from './wildEncounter'

/**
 * What a room holds (DESIGN_NOTES "Room contents"): on first entry, four d10 rolls (encounter 8–10; treasure
 * 8–9 hidden, 10 visible, +3 with an encounter; hazard 10, +3 with treasure and no encounter; feature 9–10, +1
 * with nothing else), then the encounter (3d6), treasure (3d6), hazard (d8) and feature tables. Before that, the
 * goal roll: a found goal (the unique boss) replaces everything else. Wandering encounters use the encounter
 * table without treasure.
 */

// ---------------------------------------------------------------- types

export type EncounterGroup = {
  label: string
  /** The role it fills, or "terrain" for a monster from the hex's terrain. */
  role: StatRole | 'terrain'
  denizen: string | null
  monsters: MonsterInstance[]
  /** Special ability names given to the whole group. */
  abilities: string[]
}

export type RoomEncounter = {
  /** fight: foes; helper: a minion or civilian willing to help; civilians: non-combatants only. */
  kind: 'fight' | 'helper' | 'civilians'
  /** The 3d6 encounter roll (null: the unique boss or forced roles). */
  roll: number | null
  text: string
  groups: EncounterGroup[]
  /** Non-combatants to add as NPCs (names). */
  npcs: string[]
  /** The denizen type the encounter comes from (null: terrain monsters or the unique boss). */
  denizen: string | null
  /** Which denizen role the NPCs are. */
  npcRole: 'civilian' | 'minion' | null
  /** The dungeon's unique boss. */
  unique: boolean
  /** A wandering encounter: never any treasure. */
  wandering: boolean
  /** Some foe hides or passes for something harmless: a perception check, or they ambush. */
  perception: boolean
  /** The treasure it carries, given when it is defeated (codes). */
  hoard: string[]
  resolved: boolean
  log: string[]
}

export type RoomTreasure = {
  roll: number
  text: string
  /** Codes noted in the sheet's Treasure box when taken ("M1", "C3 ×1/10"…). */
  codes: string[]
  hidden: boolean
  taken: boolean
  /** Turns needed to gather it (a full C trove: 1d6). */
  gatherTurns: number
}

export const HAZARD_KINDS = ['entry', 'environment', 'decrepit', 'triggered', 'object', 'container', 'feature', 'lethal'] as const
export type HazardKind = (typeof HAZARD_KINDS)[number]
export type HazardTrigger = 'enter' | 'encounter' | 'treasure' | 'feature'

export type RoomHazard = {
  roll: number
  kind: HazardKind
  name: string
  text: string
  /** Damage dice on a failed save (T dice), or null: save or die. */
  damage: string | null
  trigger: HazardTrigger
  /** The save the app suggests (rolls.json key); the player can change it. */
  save: string
  /** Failing sends the hero back to the room they came from; the room loses its contents. */
  leave: boolean
  /** Its condition is met (an encounter / treasure / feature is there). */
  active: boolean
  resolved: boolean
}

export type RoomFeature = {
  nature: FeatureNature
  second: FeatureLine
  secondKind: 'quality' | 'motivation'
  /** Motivation "roll again, badly hurt". */
  wounded: boolean
  specific: SpecificFeature
  examined: boolean
  /** Mechanics already applied (keys). */
  done: string[]
}

export type RoomContents = {
  log: string[]
  /** The dungeon's goal is here (a quest goal; the unique boss shows as the encounter). */
  goal: boolean
  encounter: RoomEncounter | null
  treasure: RoomTreasure | null
  hazard: RoomHazard | null
  feature: RoomFeature | null
}

export const emptyContents = (log: string[] = []): RoomContents => ({
  log,
  goal: false,
  encounter: null,
  treasure: null,
  hazard: null,
  feature: null,
})

// ---------------------------------------------------------------- room type and decor

/** Rolls the room's type (from the dungeon's category) and places its decor (battle squares inside the room). */
export function rollRoomType(
  d: DungeonState,
  room: DungeonRoom,
  data: DungeonData,
  rng: Rng = defaultRng,
): { typeKey: string; decor: PlacedDecor[]; log: string } {
  const list = data.rooms.filter((r) => r.category === d.category)
  const roll = rollDie(list.length, rng)
  const entry = list[roll - 1]
  const w = room.rect.w * BATTLE_SQUARES_PER_DUNGEON_SQUARE
  const h = room.rect.h * BATTLE_SQUARES_PER_DUNGEON_SQUARE
  const taken = new Set<string>()
  const decor: PlacedDecor[] = []
  for (const item of entry.decor) {
    const n = typeof item.count === 'number' ? item.count : (rollDice(item.count, rng)?.total ?? 1)
    for (let k = 0; k < n; k++) {
      // Keep a 1-square band along the walls clear (doorways and the hero's start).
      for (let tries = 0; tries < 20; tries++) {
        const x = 1 + rollDie(Math.max(1, w - 2), rng) - 1
        const y = 1 + rollDie(Math.max(1, h - 2), rng) - 1
        const key = `${x},${y}`
        if (taken.has(key)) continue
        taken.add(key)
        decor.push({ x, y, sprite: item.sprite, terrain: item.terrain })
        break
      }
    }
  }
  return { typeKey: entry.key, decor, log: `Room ${room.n}: d${list.length} (${roll}) ${entry.name}.` }
}

// ---------------------------------------------------------------- monsters

export type SpawnContext = { data: DungeonData; threat: number; heroLevel: number; rng: Rng }

/**
 * A denizen of this dungeon, its roles' monsters replaced by the ones the dungeon picked at creation
 * (`DungeonState.roleMonsters`; a picked monster keeps its own name). Old dungeons without picks keep the list's.
 */
function denizenOf(d: Pick<DungeonState, 'roleMonsters'>, data: DungeonData, key: string | null): Denizen | null {
  const den = (key && data.denizens.find((x) => x.key === key)) || null
  if (!den || !d.roleMonsters) return den
  const picks = d.roleMonsters[den.key] ?? {}
  const roles = Object.fromEntries(
    DENIZEN_ROLES.map((r) => [r, { name: den.roles[r].name, monster: picks[r], picked: picks[r] !== undefined }]),
  ) as Denizen['roles']
  return { ...den, roles }
}

/** A generic role's stats at threat T, named for the denizen (dungeon/role/). */
export function genericRoleMonster(role: StatRole, name: string, ctx: Pick<SpawnContext, 'data' | 'threat'>): Monster {
  const r = ctx.data.roleIndex.get(role)!
  const hd = Math.max(1, threatValue(String(r.hit_dice), ctx.threat) ?? 1)
  const ab = threatValue(String(r.attack_bonus), ctx.threat) ?? 0
  const sign = ab >= 0 ? '+' : '-'
  const dmg = r.attacks > 1 ? Array(r.attacks).fill(r.damage).join('/') : r.damage
  return resolveMonster({
    key: `dungeon_${role}`,
    name,
    armor_class: r.armor_class,
    hit_dice: hd,
    movement: `${r.movement}'`,
    skill_bonus: r.skill_bonus,
    number_appearing: 1,
    morale: r.morale,
    attacks: [`${r.attacks} ${r.attacks > 1 ? 'strikes' : 'strike'} ${sign}${Math.abs(ab)} ${dmg}`],
    description: `${name}: a dungeon ${role === 'basic' ? 'denizen' : role} (generic stats).`,
    token: r.token,
  })
}

/** The monster for a denizen role: its BFRPG stat block if it has one (user: it wins), else the generic role. */
export function roleMonster(role: StatRole, denizen: Denizen | null, ctx: Pick<SpawnContext, 'data' | 'threat'>): Monster {
  const entry = role === 'beast' ? null : denizen?.roles[role as DenizenRole]
  const name = entry?.name ?? ctx.data.roleIndex.get(role)!.name
  const bfrpg = entry?.monster ? findMonster(entry.monster) : undefined
  if (bfrpg) return { ...bfrpg, name: entry?.picked || name === bfrpg.name ? bfrpg.name : `${name} (${bfrpg.name})` }
  return genericRoleMonster(role, name, ctx)
}

const hdOf = (m: Monster): number => Math.max(1, hitDiceCount(m.hitDice))

/** Spawns one monster with no treasure of its own (dungeon treasure comes from the room). Mages get spells. */
function spawnOne(m: Monster, role: StatRole | 'terrain', ctx: SpawnContext): MonsterInstance {
  const inst = { ...spawnMonster(m, allWeapons(), ctx.rng), treasure: null }
  const caster = role === 'mage' && m.key === 'dungeon_mage' ? ctx.data.roleIndex.get('mage')!.caster_class : undefined
  if (!caster) return inst
  const level = Math.max(1, ctx.heroLevel)
  return { ...inst, casterClass: caster, casterLevel: level, spells: rollFoeSpells(caster, level, ctx.rng) }
}

const DIE_STEPS = [2, 3, 4, 6, 8, 10, 12, 20]
const stepDie = (dice: string): string =>
  dice.replace(/d(\d+)/, (_, s: string) => {
    const i = DIE_STEPS.indexOf(Number(s))
    return `d${i >= 0 && i < DIE_STEPS.length - 1 ? DIE_STEPS[i + 1] : Number(s) + 2}`
  })

/** The highest spell level a caster of this class has a slot for at `level` (at least 1). */
function maxSpellLevel(className: string, level: number): number {
  const cls = findClass(className)
  if (!cls) return 1
  const slots = spellSlots(cls, Math.max(1, level))
  let max = 1
  slots.forEach((n, i) => {
    if (n > 0) max = i + 1
  })
  return max
}

/** Applies one special ability to a spawned monster (stats it changes now; the rest is listed in `special`). */
export function applyAbility(m: MonsterInstance, a: SpecialAbility, ctx: SpawnContext): MonsterInstance {
  const mech = a.mechanic
  let out: MonsterInstance = { ...m, special: [...m.special, `${a.name}: ${a.text}`] }
  if (mech.type === 'damage_step') out = { ...out, attacks: out.attacks.map((x) => ({ ...x, damage: x.damage.map(stepDie) })) }
  else if (mech.type === 'extra_attacks') {
    const per = typeof mech.per_hd === 'number' ? mech.per_hd : 4
    const extra = Math.max(1, Math.ceil(hitDiceCount(m.hitDice) / per))
    out = {
      ...out,
      attacks: out.attacks.map((x) => ({
        ...x,
        count: x.count + extra,
        damage: [...x.damage, ...Array(extra).fill(x.damage[x.damage.length - 1] ?? '1d6')],
        strikes: [...x.strikes, ...Array(extra).fill(x.strikes[x.strikes.length - 1] ?? 'strike')],
      })),
    }
  } else if (mech.type === 'ac') out = { ...out, armorClass: out.armorClass + (typeof mech.amount === 'number' ? mech.amount : 2) }
  else if (mech.type === 'morale') out = { ...out, morale: typeof mech.value === 'number' ? mech.value : 12 }
  else if (mech.type === 'spell') {
    const cls = typeof mech.class === 'string' ? mech.class : 'Magic User'
    const def = findClass(cls)
    const top = maxSpellLevel(cls, ctx.heroLevel)
    const pool = def ? allSpells().filter((s) => (classSpellLevel(s, def) ?? 99) <= top) : []
    if (pool.length) {
      const s = pool[rollDie(pool.length, ctx.rng) - 1]
      const level = classSpellLevel(s, def!) ?? 1
      out = {
        ...out,
        casterClass: out.casterClass ?? cls,
        casterLevel: out.casterLevel ?? Math.max(1, ctx.heroLevel),
        spells: [...out.spells, { key: s.key, name: s.name, level, used: false }],
      }
    }
  } else if (mech.type === 'gilded') {
    const cp = Math.max(1, ctx.threat) * 10000
    out = { ...out, treasure: [out.treasure, `valuables worth ${formatMoney(cp)}`].filter(Boolean).join(' + ') }
  } else if (mech.type === 'enslave') {
    const save = rollDie(2, ctx.rng) === 1 ? 'WIS' : 'INT'
    out = { ...out, special: out.special.map((s) => (s.startsWith(`${a.name}:`) ? `${s} (${save} save)` : s)) }
  }
  return out
}

/**
 * Special abilities (user): unique creatures and novel foes (terrain monsters, unique bosses): 1 in 6 chance of
 * 1d6−2 abilities; a common group: 5 %, rolled once per group (then 1d6−2, at least 1: Claude).
 */
export function rollAbilities(kind: 'unique' | 'common', data: DungeonData, rng: Rng = defaultRng): { abilities: SpecialAbility[]; log: string } {
  let count: number
  let log: string
  if (kind === 'unique') {
    const c = rollDie(6, rng)
    if (c !== 1) return { abilities: [], log: `Special abilities 1d6 (${c}): none.` }
    const n = rollDie(6, rng)
    count = Math.max(0, n - 2)
    log = `Special abilities 1d6 (1): 1d6−2 (${n}−2) = ${count}`
  } else {
    const c = rollDie(100, rng)
    if (c > 5) return { abilities: [], log: '' }
    const n = rollDie(6, rng)
    count = Math.max(1, n - 2)
    log = `Special abilities d100 (${c} ≤ 5): 1d6−2 (${n}−2), at least 1 = ${count}`
  }
  const picks: SpecialAbility[] = []
  for (let tries = 0; picks.length < Math.min(count, data.abilities.length) && tries < 100; tries++) {
    const a = data.abilities[rollDie(data.abilities.length, rng) - 1]
    if (!picks.includes(a)) picks.push(a)
  }
  return { abilities: picks, log: `${log}${picks.length ? `: ${picks.map((a) => a.name).join(', ')}` : ''}.` }
}

const withAbilities = (g: EncounterGroup, abilities: SpecialAbility[], ctx: SpawnContext): EncounterGroup =>
  abilities.length
    ? { ...g, monsters: g.monsters.map((m) => abilities.reduce((x, a) => applyAbility(x, a, ctx), m)), abilities: abilities.map((a) => a.name) }
    : g

/**
 * "N HD worth of foes" (user): whole monsters of the named roles (each with its real HD) while they fit, picked
 * at random (roles not met yet are favoured), then generic 1-HD minions for the rest: Σ HD = N exactly.
 */
export function fillHd(
  budget: number,
  roles: readonly StatRole[],
  denizen: Denizen | null,
  ctx: SpawnContext,
  missing: readonly DenizenRole[] = [],
): { groups: EncounterGroup[]; log: string } {
  const byRole = new Map<StatRole, { monster: Monster; list: MonsterInstance[] }>()
  let left = Math.max(1, Math.floor(budget))
  for (let guard = 0; guard < 200 && left > 0; guard++) {
    const fits = roles.map((r) => ({ r, m: roleMonster(r, denizen, ctx) })).filter((x) => hdOf(x.m) <= left)
    if (!fits.length) break
    const pick = weightedPick(
      fits.map((x) => ({ item: x, weight: missing.includes(x.r as DenizenRole) ? 3 : 1 })),
      ctx.rng,
    )!
    const slot = byRole.get(pick.r) ?? { monster: pick.m, list: [] }
    slot.list.push(spawnOne(pick.m, pick.r, ctx))
    byRole.set(pick.r, slot)
    left -= hdOf(pick.m)
  }
  const groups: EncounterGroup[] = [...byRole].map(([role, s]) => ({
    label: s.monster.name,
    role,
    denizen: denizen?.key ?? null,
    monsters: s.list,
    abilities: [],
  }))
  if (left > 0) {
    const name = denizen?.roles.minion.name ?? 'Minion'
    const m = genericRoleMonster('minion', name, ctx)
    const list = Array.from({ length: left }, () => spawnOne(m, 'minion', ctx))
    const known = groups.find((g) => g.role === 'minion' && g.monsters[0]?.key === m.key)
    if (known) known.monsters.push(...list)
    else groups.push({ label: name, role: 'minion', denizen: denizen?.key ?? null, monsters: list, abilities: [] })
  }
  const log = `${budget} HD: ${groups.map((g) => `${g.monsters.length} × ${g.label}`).join(', ')}.`
  return { groups, log }
}

/** Monsters of the hex's terrain (wilderness rule: HD ≤ T + 3), with their number appearing. Null if none. */
function terrainGroup(d: DungeonState, ctx: SpawnContext): EncounterGroup | null {
  const pool = encounterCandidates(d.terrain, ctx.threat)
  const m = weightedPick(
    pool.map((x) => ({ item: x, weight: x.frequency ?? 1 })),
    ctx.rng,
  )
  if (!m) return null
  const { count } = rollNumberAppearing(m, ctx.rng)
  return { label: m.name, role: 'terrain', denizen: null, monsters: Array.from({ length: count }, () => spawnOne(m, 'terrain', ctx)), abilities: [] }
}

/** Monsters of the hex's terrain with HD from T+3 to T+5 (unique boss candidates). */
export function uniqueBossCandidates(terrainKey: string, threat: number): Monster[] {
  const t = findTerrain(terrainKey)
  const key = t ? monsterTerrainKey(t) : terrainKey
  const lo = Math.max(1, threat) + 3
  return allMonsters().filter((m) => m.terrains.includes(key) && hdOf(m) >= lo && hdOf(m) <= lo + 2)
}

/** The highest hoard a monster can carry (H by its HD). */
export const maxHoardCode = (m: Pick<Monster, 'hitDice'> | Pick<MonsterInstance, 'hitDice'>): string =>
  `H${treasureRange(hitDiceCount(m.hitDice)).max}`

/**
 * The unique boss (user): a terrain monster with HD T+3 … T+5 (else a generic Boss), guarded by 3d6 HD of
 * minions, elites and mages, with the special-ability roll, always carrying the highest H it can carry.
 */
export function uniqueBossEncounter(d: DungeonState, ctx: SpawnContext): RoomEncounter {
  const log: string[] = []
  const pool = uniqueBossCandidates(d.terrain, ctx.threat)
  const denizen = denizenOf(d, ctx.data, d.denizens[rollDie(d.denizens.length, ctx.rng) - 1] ?? null)
  let boss: Monster
  if (pool.length) boss = weightedPick(pool.map((x) => ({ item: x, weight: x.frequency ?? 1 })), ctx.rng)!
  else {
    boss = genericRoleMonster('boss', denizen?.roles.boss.name ?? 'Boss', ctx)
    log.push(`No monster of this land has HD ${ctx.threat + 3}–${ctx.threat + 5}: a generic boss.`)
  }
  const ab = rollAbilities('unique', ctx.data, ctx.rng)
  log.push(`The master of this place: ${boss.name} (HD ${boss.hitDice}).`, ab.log)
  let bossGroup: EncounterGroup = {
    label: boss.name,
    role: 'boss',
    denizen: null,
    monsters: [{ ...spawnOne(boss, 'terrain', ctx), treasure: maxHoardCode(boss) }],
    abilities: [],
  }
  bossGroup = withAbilities(bossGroup, ab.abilities, ctx)
  const guardRoll = rollThreatDice('3d6', 1, ctx.rng)!
  const guard = fillHd(guardRoll.total, ['minion', 'elite', 'mage'], denizen, ctx)
  log.push(`Guard 3d6 (${guardRoll.rolls.join('+')}) = ${guard.log}`)
  return {
    kind: 'fight',
    roll: null,
    text: `The dungeon's master, ${boss.name}, and its guard.`,
    groups: [bossGroup, ...guard.groups],
    npcs: [],
    denizen: denizen?.key ?? null,
    npcRole: null,
    unique: true,
    wandering: false,
    perception: hasPerceptionAbility([bossGroup]),
    hoard: [],
    resolved: false,
    log,
  }
}

const hasPerceptionAbility = (groups: readonly EncounterGroup[]): boolean =>
  groups.some((g) => g.monsters.some((m) => m.special.some((s) => /^(Disguised|Unseen):/.test(s))))

/** Roles not met yet, per denizen of the dungeon. */
export function missingRoles(d: DungeonState): { denizen: string; roles: DenizenRole[] }[] {
  const all: DenizenRole[] = ['basic', 'minion', 'elite', 'boss', 'mage', 'civilian']
  return d.denizens
    .map((k) => ({ denizen: k, roles: all.filter((r) => !(d.seenRoles[k] ?? []).includes(r)) }))
    .filter((x) => x.roles.length)
}

/** Marks the roles an encounter showed as met. */
export function noteSeenRoles(d: DungeonState, e: RoomEncounter): DungeonState {
  const seen = { ...d.seenRoles }
  const add = (k: string | null, r: DenizenRole) => {
    if (!k || !(k in seen) || seen[k].includes(r)) return
    seen[k] = [...seen[k], r]
  }
  for (const g of e.groups) if (g.role !== 'terrain' && g.role !== 'beast') add(g.denizen, g.role)
  if (e.npcs.length && e.npcRole) add(e.denizen, e.npcRole)
  return { ...d, seenRoles: seen }
}

/**
 * The encounter table (3d6; DESIGN_NOTES "Encounter found"). `wandering`: no treasure. When the rooms left are
 * few and some denizen roles were never met, those roles are forced (user: every role appears at least once).
 */
export function rollEncounter(
  d: DungeonState,
  ctx: SpawnContext,
  options: { wandering?: boolean; forceMissing?: boolean } = {},
): RoomEncounter {
  const missing = missingRoles(d)
  if (options.forceMissing && missing.length) {
    // Every role not met yet, of every denizen type, is here.
    const groups: EncounterGroup[] = []
    const npcs: string[] = []
    for (const m of missing) {
      const denizen = denizenOf(d, ctx.data, m.denizen)
      for (const r of m.roles) {
        if (r === 'civilian') {
          if (denizen) npcs.push(denizen.roles.civilian.name)
          continue
        }
        const mon = roleMonster(r, denizen, ctx)
        groups.push({ label: mon.name, role: r, denizen: m.denizen, monsters: [spawnOne(mon, r, ctx)], abilities: [] })
      }
    }
    const names = missing.map((m) => denizenOf(d, ctx.data, m.denizen)?.name ?? m.denizen).join(' and ')
    return {
      kind: groups.length ? 'fight' : 'civilians',
      roll: null,
      text: `The rest of the ${names} gather here.`,
      groups,
      npcs,
      denizen: missing[0].denizen,
      npcRole: npcs.length ? 'civilian' : null,
      unique: false,
      wandering: !!options.wandering,
      perception: false,
      hoard: [],
      resolved: false,
      log: [`Roles not met yet: ${missing.map((m) => m.roles.join(', ')).join('; ')}.`],
    }
  }
  const dKey = d.denizens[rollDie(d.denizens.length, ctx.rng) - 1] ?? null
  const denizen = denizenOf(d, ctx.data, dKey)
  const miss = missing.find((x) => x.denizen === dKey)?.roles ?? []
  const roll = rollThreatDice('3d6', 1, ctx.rng)!
  const r = roll.total
  const T = ctx.threat
  const log = [`Encounter 3d6 (${roll.rolls.join('+')}) = ${r}${denizen ? ` (${denizen.name})` : ''}.`]
  const base = { roll: r, npcs: [] as string[], denizen: dKey, npcRole: null as RoomEncounter['npcRole'], unique: false, wandering: !!options.wandering, hoard: [] as string[], resolved: false }
  const dice = (expr: string) => {
    const x = rollThreatDice(expr, T, ctx.rng)!
    return { total: Math.max(1, x.total), text: `${expr.replace(/T/g, String(T))} (${x.rolls.join('+')}${x.modifier ? `+${x.modifier}` : ''}) = ${Math.max(1, x.total)}` }
  }
  const minionish: StatRole[] = ['basic', 'minion']

  if (r === 3) {
    const who = rollDie(2, ctx.rng) === 1 ? 'minion' : 'civilian'
    const name = who === 'minion' ? (denizen?.roles.minion.name ?? 'A minion') : (denizen?.roles.civilian.name ?? 'A civilian')
    return { ...base, kind: 'helper', text: `${name}, willing to help you.`, groups: [], npcs: [name], npcRole: who, perception: false, log }
  }
  if (r <= 5) {
    const g = terrainGroup(d, ctx)
    if (g) {
      const ab = rollAbilities('unique', ctx.data, ctx.rng)
      const group = withAbilities(g, ab.abilities, ctx)
      log.push(`An unusual foe from the land around: ${group.monsters.length} × ${group.label}.`, ab.log)
      return { ...base, kind: 'fight', text: `Something that wandered in: ${group.label}.`, groups: [group], denizen: null, perception: hasPerceptionAbility([group]), log }
    }
    log.push('Nothing from the land around lives here: minions instead.')
  }
  let groups: EncounterGroup[]
  let text: string
  if (r <= 8) {
    const n = dice('1d4+T')
    if (rollDie(2, ctx.rng) === 2) {
      const name = denizen?.roles.civilian.name ?? 'Civilians'
      log.push(`Civilians: ${n.total}.`)
      return { ...base, kind: 'civilians', text: `${n.total} ${name} (non-combatants).`, groups: [], npcs: [`${name} (${n.total})`], npcRole: 'civilian', perception: false, log }
    }
    const elite = rollDie(2, ctx.rng) === 2
    const f = fillHd(n.total, elite ? [...minionish, 'elite'] : minionish, denizen, ctx, miss)
    groups = f.groups
    text = `${n.text} HD of minions${elite ? ', perhaps an elite' : ''}.`
    log.push(f.log)
  } else if (r <= 12) {
    const n = dice('2d4+T')
    const f = fillHd(n.total, [...minionish, 'elite'], denizen, ctx, miss)
    groups = f.groups
    text = `${n.text} HD of minions and elites.`
    log.push(f.log)
  } else if (r <= 15) {
    const n = dice('1d6+T')
    const f = fillHd(n.total, [...minionish, 'elite'], denizen, ctx, miss)
    groups = f.groups
    text = `${n.text} HD of minions and elites`
    log.push(f.log)
    if (rollDie(2, ctx.rng) === 2) {
      const b = fillHd(Math.max(1, T), ['beast'], null, ctx)
      groups.push(...b.groups.filter((g) => g.role === 'beast'))
      text += `, with ${T} HD of guard beasts`
      log.push(`Guard beasts: ${b.log}`)
    }
    text += '.'
  } else if (r <= 17) {
    const a = dice('2d4')
    const f1 = fillHd(a.total, minionish, denizen, ctx, miss)
    const f2 = fillHd(2 * Math.max(1, T), ['elite', 'mage', 'boss'], denizen, ctx, miss)
    groups = [...f1.groups, ...f2.groups]
    text = `${a.text} HD of minions and ${2 * T} HD of elites, mages or bosses.`
    log.push(f1.log, f2.log)
  } else {
    const boss = roleMonster('boss', denizen, ctx)
    groups = [{ label: boss.name, role: 'boss', denizen: dKey, monsters: [spawnOne(boss, 'boss', ctx)], abilities: [] }]
    text = `${boss.name}, a boss`
    if (rollDie(2, ctx.rng) === 2) {
      const g = dice('3d6')
      const f = fillHd(g.total, ['minion', 'elite', 'mage'], denizen, ctx, miss)
      groups.push(...f.groups)
      text += `, with a guard of ${g.text} HD`
      log.push(f.log)
    }
    text += '.'
  }
  const common = rollAbilities('common', ctx.data, ctx.rng)
  if (common.abilities.length) {
    groups = groups.map((g, i) => (i === 0 ? withAbilities(g, common.abilities, ctx) : g))
    log.push(common.log)
  }
  return { ...base, kind: 'fight', text, groups, perception: hasPerceptionAbility(groups), log }
}

// ---------------------------------------------------------------- treasure

export type TreasureRoll = { treasure: RoomTreasure | null; fakeHazard: boolean; noEncounterHoard: boolean; encounterHoard: boolean; checkEncounterAgain: boolean; log: string }

/** The treasure table (3d6). C = C*T*, capped at C9 (user: Cx where x is T). */
export function rollTreasure(threat: number, hidden: boolean, hasEncounter: boolean, rng: Rng = defaultRng): TreasureRoll {
  const roll = rollThreatDice('3d6', 1, rng)!
  const r = roll.total
  const c = `C${Math.min(9, Math.max(1, threat))}`
  const head = `Treasure 3d6 (${roll.rolls.join('+')}) = ${r}`
  const out = (text: string, codes: string[], extra: Partial<TreasureRoll> = {}, gatherTurns = 0): TreasureRoll => ({
    treasure: codes.length ? { roll: r, text, codes, hidden, taken: false, gatherTurns } : null,
    fakeHazard: false,
    noEncounterHoard: false,
    encounterHoard: false,
    checkEncounterAgain: false,
    log: `${head}: ${text}`,
    ...extra,
  })
  if (r === 3) return out('it only looks like treasure: a hazard!', [], { fakeHazard: true })
  if (r <= 5) return out('coins, furnishings or items (M1).', ['M1'])
  if (r <= 8) return out('valuable room contents (M2); the foes carry nothing.', ['M2'], { noEncounterHoard: true })
  if (r <= 12)
    return hasEncounter
      ? out("the foes' own hoard.", [], { encounterHoard: true })
      : out('valuable room contents (M1).', ['M1'])
  if (r <= 15) return out(`a tenth of a ${c} trove.`, [`${c} ×1/10`])
  if (r <= 17) return out(`a quarter of a ${c} trove${hasEncounter ? '' : '; its keepers may be near'}.`, [`${c} ×1/4`], { checkEncounterAgain: !hasEncounter })
  const turns = rollDie(6, rng)
  return out(`a full ${c} trove! Gathering it takes 1d6 (${turns}) turns.`, [c], {}, turns)
}

// ---------------------------------------------------------------- hazards

const HAZARDS: readonly Omit<RoomHazard, 'roll' | 'active' | 'resolved'>[] = [
  { kind: 'entry', name: 'Entry trap', text: 'A trap springs as you step in.', damage: 'Td4', trigger: 'enter', save: 'dexterity_save', leave: false },
  { kind: 'environment', name: 'Foul air or footing', text: 'Bad air, slick stone or a sudden drop.', damage: 'Td4', trigger: 'enter', save: 'constitution_save', leave: false },
  { kind: 'decrepit', name: 'Decrepit structure', text: 'The room starts to give way.', damage: 'Td6', trigger: 'enter', save: 'dexterity_save', leave: true },
  { kind: 'triggered', name: 'Triggered danger', text: 'The fight sets something off.', damage: 'Td6', trigger: 'encounter', save: 'dexterity_save', leave: false },
  { kind: 'object', name: 'Dangerous object', text: 'Something here is deadly to touch.', damage: 'Td6', trigger: 'enter', save: 'dexterity_save', leave: false },
  { kind: 'container', name: 'Trapped container', text: 'The treasure is trapped.', damage: 'Td6', trigger: 'treasure', save: 'dexterity_save', leave: false },
  { kind: 'feature', name: 'Trapped feature', text: 'The feature is trapped.', damage: 'Td6', trigger: 'feature', save: 'dexterity_save', leave: false },
  { kind: 'lethal', name: 'Lethal trap', text: 'A deadly trap or a deadly place.', damage: null, trigger: 'enter', save: 'constitution_save', leave: false },
]

/** The hazard table (d8). Conditional hazards are inactive when their thing isn't there. */
export function rollHazard(has: { encounter: boolean; treasure: boolean; feature: boolean }, rng: Rng = defaultRng): RoomHazard {
  const roll = rollDie(8, rng)
  const h = HAZARDS[roll - 1]
  const active = h.trigger === 'enter' || has[h.trigger]
  return { ...h, roll, active, resolved: !active }
}

// ---------------------------------------------------------------- features

/** A feature: nature, then a motivation (creatures) or a quality (objects), and a specific detail of its group. */
export function rollFeature(data: DungeonData, rng: Rng = defaultRng): { feature: RoomFeature; log: string } {
  const pick = <T>(list: readonly T[]): T => list[rollDie(list.length, rng) - 1]
  const nature = pick(data.natures)
  let wounded = false
  let second: FeatureLine
  let secondKind: 'quality' | 'motivation'
  if (nature.kind === 'creature') {
    secondKind = 'motivation'
    second = pick(data.motivations)
    for (let k = 0; second.mechanic?.type === 'reroll_wounded' && k < 20; k++) {
      wounded = true
      second = pick(data.motivations)
    }
  } else {
    secondKind = 'quality'
    second = pick(data.qualities)
  }
  const specific = pick(data.specific.filter((s) => s.group === nature.group))
  return {
    feature: { nature, second, secondKind, wounded, specific, examined: false, done: [] },
    log: `Feature: ${nature.name}: ${specific.text}. ${second.text}${wounded ? ' (badly hurt)' : ''}`,
  }
}

// ---------------------------------------------------------------- the room

export type ContentsContext = SpawnContext & {
  /** The previous room had a map clue: treasure here is found without searching. */
  mapClue: boolean
}

/**
 * Rolls a room's contents on first entry. The goal roll comes first (if the goal is still to find): a hit
 * replaces everything (the unique boss, or a quest goal). Returns the updated dungeon (goal, roles met).
 */
export function generateContents(d: DungeonState, roomId: string, ctx: ContentsContext): { dungeon: DungeonState; contents: RoomContents } {
  const room = findRoom(d, roomId)
  if (!room) throw new Error(`No room ${roomId}`)
  if (room.dead) return { dungeon: d, contents: emptyContents(['Nothing is left here.']) }
  let dungeon = d
  const log: string[] = []
  const k = exploredCount(d) + (room.explored ? 0 : 1)
  const isLast = d.rooms.length >= totalLocations(d) && d.rooms.every((r) => r.id === roomId || r.explored || r.collapsed)

  // Every role at least once (user): when the rooms left are fewer than the denizen types with roles never met,
  // those roles are here (one type per room; the last room takes all that remain).
  const roomsLeft = totalLocations(d) - k
  const forceMissing = missingRoles(d).length > 0 && roomsLeft < missingRoles(d).length

  if (!d.goal.roomId && !d.goal.absent) {
    const g = rollGoal(d, k, isLast, ctx.rng)
    log.push(g.log)
    if (g.found || g.absent) dungeon = { ...dungeon, goal: { ...dungeon.goal, roomId: g.found ? roomId : null, absent: g.absent } }
    if (g.found) {
      if (d.goal.goal.kind === 'quest') return { dungeon, contents: { ...emptyContents(log), goal: true } }
      let enc = uniqueBossEncounter(dungeon, ctx)
      if (forceMissing) {
        // The roles never met join the boss.
        const rest = rollEncounter(dungeon, ctx, { forceMissing: true })
        enc = { ...enc, groups: [...enc.groups, ...rest.groups], npcs: rest.npcs, npcRole: rest.npcRole, denizen: rest.denizen, log: [...enc.log, ...rest.log] }
      }
      return { dungeon: noteSeenRoles(dungeon, enc), contents: { ...emptyContents([...log, ...enc.log]), encounter: enc } }
    }
  }

  const d10 = () => rollDie(10, ctx.rng)
  const eRoll = d10()
  let hasEnc = eRoll >= 8
  const tRoll = d10() + (hasEnc ? 3 : 0)
  let hasTreasure = tRoll >= 8
  const hiddenTreasure = hasTreasure && tRoll <= 9
  const hRoll = d10() + (hasTreasure && !hasEnc ? 3 : 0)
  let hasHazard = hRoll >= 10
  const fRoll = d10() + (!hasEnc && !hasTreasure && !hasHazard ? 1 : 0)
  const hasFeature = fRoll >= 9
  log.push(
    `Contents d10: encounter ${eRoll}${hasEnc ? ' yes' : ''}, treasure ${tRoll}${hasTreasure ? (hiddenTreasure ? ' hidden' : ' yes') : ''}, ` +
      `hazard ${hRoll}${hasHazard ? ' yes' : ''}, feature ${fRoll}${hasFeature ? ' yes' : ''}.`,
  )

  let treasure: RoomTreasure | null = null
  let encounterHoard = false
  let noHoard = false
  if (hasTreasure) {
    const t = rollTreasure(ctx.threat, hiddenTreasure && !ctx.mapClue, hasEnc, ctx.rng)
    log.push(t.log)
    treasure = t.treasure
    encounterHoard = t.encounterHoard
    noHoard = t.noEncounterHoard
    if (t.fakeHazard) hasHazard = true
    if (t.checkEncounterAgain) {
      const again = d10()
      log.push(`Encounter again d10 (${again})${again >= 8 ? ': yes' : ''}.`)
      if (again >= 8) hasEnc = true
    }
    hasTreasure = !!treasure || encounterHoard
  }
  if (forceMissing) hasEnc = true

  let encounter: RoomEncounter | null = null
  if (hasEnc) {
    encounter = rollEncounter(dungeon, ctx, { forceMissing })
    log.push(...encounter.log)
    if (encounterHoard && encounter.kind === 'fight' && !noHoard) {
      const strongest = encounter.groups.flatMap((g) => g.monsters).sort((a, b) => hitDiceCount(b.hitDice) - hitDiceCount(a.hitDice))[0]
      if (strongest) encounter = { ...encounter, hoard: [maxHoardCode(strongest)] }
    } else if (encounterHoard) treasure = { roll: 0, text: 'valuable room contents (M1).', codes: ['M1'], hidden: hiddenTreasure && !ctx.mapClue, taken: false, gatherTurns: 0 }
    dungeon = noteSeenRoles(dungeon, encounter)
  }
  const feature = hasFeature ? rollFeature(ctx.data, ctx.rng) : null
  if (feature) log.push(feature.log)
  let hazard: RoomHazard | null = null
  if (hasHazard) {
    hazard = rollHazard({ encounter: !!encounter, treasure: hasTreasure, feature: !!feature }, ctx.rng)
    log.push(`Hazard d8 (${hazard.roll}): ${hazard.name}${hazard.active ? '' : ' (nothing here sets it off)'}.`)
  }
  return { dungeon, contents: { log, goal: false, encounter, treasure, hazard, feature: feature?.feature ?? null } }
}

/** A wandering encounter: the encounter table, never any treasure (user). */
export function wanderingEncounter(d: DungeonState, ctx: SpawnContext): { dungeon: DungeonState; encounter: RoomEncounter } {
  const e = { ...rollEncounter(d, ctx, { wandering: true }), hoard: [] }
  return { dungeon: noteSeenRoles(d, e), encounter: e }
}

/** Treasure codes the defeated foes leave (their hoard and what they carried). */
export const encounterLoot = (e: RoomEncounter): string[] =>
  e.wandering ? [] : [...e.hoard, ...e.groups.flatMap((g) => g.monsters.map((m) => m.treasure).filter((t): t is string => !!t))]

// ---------------------------------------------------------------- feature mechanics

/** A hazard of a given kind, active now (a feature that endangers, a poisonous object: "lethal"). */
export function hazardOfKind(kind: HazardKind): RoomHazard {
  const h = HAZARDS.find((x) => x.kind === kind) ?? HAZARDS[0]
  return { ...h, roll: HAZARDS.indexOf(h) + 1, trigger: 'enter', active: true, resolved: false }
}

const fightOf = (text: string, groups: EncounterGroup[], denizen: string | null, log: string[]): RoomEncounter => ({
  kind: 'fight',
  roll: null,
  text,
  groups,
  npcs: [],
  denizen,
  npcRole: null,
  unique: false,
  wandering: false,
  perception: hasPerceptionAbility(groups),
  hoard: [],
  resolved: false,
  log,
})

/** "A minion or beast lairs in it": one fitting minion (or a beast at T HD). */
export function lairEncounter(d: DungeonState, ctx: SpawnContext): RoomEncounter {
  const denizen = denizenOf(d, ctx.data, d.denizens[rollDie(d.denizens.length, ctx.rng) - 1] ?? null)
  const role: StatRole = rollDie(2, ctx.rng) === 1 ? 'minion' : 'beast'
  const m = roleMonster(role, denizen, ctx)
  return fightOf(`${m.name} lairs here!`, [{ label: m.name, role, denizen: denizen?.key ?? null, monsters: [spawnOne(m, role, ctx)], abilities: [] }], denizen?.key ?? null, [])
}

/** A dangerous intruder or beast (a feature): a monster of the hex's terrain, with the special-ability roll. */
export function intruderEncounter(d: DungeonState, ctx: SpawnContext): RoomEncounter | null {
  const g = terrainGroup(d, ctx)
  if (!g) return null
  const one = { ...g, monsters: g.monsters.slice(0, 1) }
  const ab = rollAbilities('unique', ctx.data, ctx.rng)
  const group = withAbilities(one, ab.abilities, ctx)
  return fightOf(`A dangerous intruder: ${group.label}.`, [group], null, [ab.log])
}
