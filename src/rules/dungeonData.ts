import { parseDice } from './damage'
import { parseThreatExpr, threatValue } from './threat'

/**
 * Dungeon data (DESIGN_NOTES "Dungeon adventures"; files in dungeon/, documented in dungeon/README.md):
 * categories, dungeon types, rooms (with decor), sizes, generic role stats, room features, special abilities,
 * and the denizen table (private ref/sh/ transcription or our placeholder, loaded in src/data/dungeonData.ts).
 */

export const STAIRS_WAYS = ['up', 'down', 'either'] as const
export type StairsWay = (typeof STAIRS_WAYS)[number]

/** Roles with stats (dungeon/role/): the basic type uses the Vermin stats; Beast is its own category. */
export const STAT_ROLES = ['basic', 'minion', 'beast', 'elite', 'mage', 'boss'] as const
export type StatRole = (typeof STAT_ROLES)[number]

/** The roles a denizen type brings (its columns). Civilians are not combatants. */
export const DENIZEN_ROLES = ['basic', 'minion', 'elite', 'boss', 'mage', 'civilian'] as const
export type DenizenRole = (typeof DENIZEN_ROLES)[number]

/** What a decor object is on the battle map. */
export const DECOR_TERRAINS = ['none', 'water', 'wall', 'difficult', 'partial_cover', 'heavy_cover'] as const
export type DecorTerrain = (typeof DECOR_TERRAINS)[number]

export type DungeonCategory = { key: string; name: string; d10: [number, number]; floor: string; wall: string }
export type DungeonTypeEntry = { key: string; category: string; name: string; stairs: StairsWay }
export type DecorEntry = { sprite: string; terrain: DecorTerrain; count: string | number }
export type RoomEntry = { key: string; category: string; name: string; decor: DecorEntry[] }
export type SizeEntry = { key: string; d12: number; parts: string; locations: string; small?: boolean }
export type RoleEntry = {
  key: StatRole
  name: string
  hit_dice: string | number
  armor_class: number
  attack_bonus: string | number
  damage: string
  /** Attacks per round (Beast: 2). */
  attacks: number
  morale: number
  skill_bonus: number
  movement: number
  caster_class?: string
  token?: string
  /**
   * Denizen roles only: the average HD of the role's monsters (from the old denizen list). Each new dungeon picks,
   * per denizen and role, a BFRPG monster with HD avg_hd − 1 … avg_hd + 1 (`pickRoleMonsters`). Absent: the
   * generic stats above.
   */
  avg_hd?: number
}

/** A mechanic attached to a feature or special ability: `{type, …}` (dungeon/README.md lists the types). */
export type Mechanic = { type: string } & Record<string, unknown>

export type FeatureNature = {
  key: string
  name: string
  kind: 'creature' | 'object'
  group: string
  spawn?: 'npc' | 'terrain_monster'
}
export type FeatureLine = { key: string; text: string; mechanic?: Mechanic }
export type SpecificFeature = FeatureLine & { group: string }
export type SpecialAbility = { key: string; name: string; text: string; mechanic: Mechanic }

export type DenizenRoleEntry = {
  name: string
  monster?: string
  /** Set by the dungeon (not data): the monster was picked by HD, so it shows under its own name. */
  picked?: boolean
}
export type Denizen = { key: string; name: string; roles: Record<DenizenRole, DenizenRoleEntry> }
export type DenizenOrigin = 'private' | 'placeholder'

export type RawDungeonData = {
  categories: readonly DungeonCategory[]
  types: readonly DungeonTypeEntry[]
  rooms: readonly RoomEntry[]
  sizes: readonly SizeEntry[]
  roles: readonly RoleEntry[]
  natures: readonly FeatureNature[]
  qualities: readonly FeatureLine[]
  motivations: readonly FeatureLine[]
  specific: readonly SpecificFeature[]
  abilities: readonly SpecialAbility[]
  denizens: readonly Denizen[]
  denizenOrigin: DenizenOrigin
}

export type DungeonData = RawDungeonData & {
  /** Sorted by d12, one per result 1–12. */
  sizes: readonly SizeEntry[]
  roleIndex: ReadonlyMap<StatRole, RoleEntry>
}

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v)
const text = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''

/** Checks the dungeon data; throws naming the entry. (Monster keys are checked by a test: the catalog loads later.) */
export function resolveDungeonData(raw: RawDungeonData): DungeonData {
  const cats = new Set<string>()
  let d10 = 1
  for (const c of [...raw.categories].sort((a, b) => a.d10[0] - b.d10[0])) {
    const fail = (m: string): never => {
      throw new Error(`dungeon category "${c.key}": ${m}`)
    }
    if (!text(c.name) || !text(c.floor) || !text(c.wall)) fail('needs "name", "floor" and "wall"')
    if (!Array.isArray(c.d10) || c.d10[0] !== d10 || !(c.d10[1] >= c.d10[0])) fail(`d10 range must start at ${d10}`)
    d10 = c.d10[1] + 1
    cats.add(c.key)
  }
  if (d10 !== 11) throw new Error('dungeon categories must cover d10 1–10')
  for (const t of raw.types) {
    if (!cats.has(t.category)) throw new Error(`dungeon type "${t.key}": unknown category "${t.category}"`)
    if (!text(t.name) || !(STAIRS_WAYS as readonly string[]).includes(t.stairs))
      throw new Error(`dungeon type "${t.key}": needs "name" and "stairs" (up / down / either)`)
  }
  for (const r of raw.rooms) {
    if (!cats.has(r.category)) throw new Error(`dungeon room "${r.key}": unknown category "${r.category}"`)
    if (!text(r.name) || !Array.isArray(r.decor)) throw new Error(`dungeon room "${r.key}": needs "name" and "decor"`)
    for (const d of r.decor) {
      if (!text(d.sprite) || !(DECOR_TERRAINS as readonly string[]).includes(d.terrain))
        throw new Error(`dungeon room "${r.key}": decor needs "sprite" and a known "terrain"`)
      if (!(isInt(d.count) && d.count > 0) && !(typeof d.count === 'string' && parseDice(d.count)))
        throw new Error(`dungeon room "${r.key}": decor count "${d.count}" must be a number or dice`)
    }
  }
  for (const c of cats) {
    if (!raw.types.some((t) => t.category === c)) throw new Error(`dungeon category "${c}" has no types`)
    if (!raw.rooms.some((r) => r.category === c)) throw new Error(`dungeon category "${c}" has no rooms`)
  }
  const sizes = [...raw.sizes].sort((a, b) => a.d12 - b.d12)
  sizes.forEach((s, i) => {
    if (s.d12 !== i + 1) throw new Error(`dungeon sizes must cover d12 1–12 once (at "${s.key}")`)
    if (!parseThreatExpr(s.parts, 1) || !parseThreatExpr(s.locations, 1))
      throw new Error(`dungeon size "${s.key}": "parts" and "locations" must be numbers or dice`)
  })
  if (sizes.length !== 12) throw new Error('dungeon sizes must cover d12 1–12')
  const roleIndex = new Map<StatRole, RoleEntry>()
  for (const r of raw.roles) {
    const fail = (m: string): never => {
      throw new Error(`dungeon role "${r.key}": ${m}`)
    }
    if (!(STAT_ROLES as readonly string[]).includes(r.key)) fail(`unknown role (one of ${STAT_ROLES.join(', ')})`)
    if (threatValue(String(r.hit_dice), 1) === null || threatValue(String(r.attack_bonus), 1) === null)
      fail('"hit_dice" and "attack_bonus" must be numbers or use T')
    if (!parseDice(r.damage)) fail(`"damage" "${r.damage}" must be dice`)
    if (!isInt(r.armor_class) || !isInt(r.morale) || !isInt(r.movement) || !isInt(r.attacks) || r.attacks < 1)
      fail('"armor_class", "morale", "movement" and "attacks" must be whole numbers')
    if (r.avg_hd !== undefined && (typeof r.avg_hd !== 'number' || !(r.avg_hd > 0))) fail('"avg_hd" must be a positive number')
    roleIndex.set(r.key, r)
  }
  for (const k of STAT_ROLES) if (!roleIndex.has(k)) throw new Error(`dungeon roles: "${k}" is missing`)
  const groups = new Set(raw.specific.map((s) => s.group))
  for (const n of raw.natures) {
    if (n.kind !== 'creature' && n.kind !== 'object') throw new Error(`feature nature "${n.key}": kind must be creature or object`)
    if (!groups.has(n.group)) throw new Error(`feature nature "${n.key}": no specific features in group "${n.group}"`)
  }
  for (const list of [raw.qualities, raw.motivations, raw.specific, raw.abilities] as const)
    for (const l of list as readonly FeatureLine[]) if (!text(l.text)) throw new Error(`dungeon feature "${l.key}": needs "text"`)
  if (!raw.natures.length || !raw.qualities.length || !raw.motivations.length || !raw.abilities.length)
    throw new Error('dungeon features and special abilities must not be empty')
  if (!raw.denizens.length) throw new Error('dungeon denizens: the table is empty')
  for (const d of raw.denizens)
    for (const role of DENIZEN_ROLES)
      if (!text(d.roles?.[role]?.name)) throw new Error(`dungeon denizen "${d.key}": role "${role}" needs a name`)
  return { ...raw, sizes, roleIndex }
}
