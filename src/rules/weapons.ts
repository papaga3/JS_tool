import { getItemCatalog } from '../data/catalogRegistry'
import { isRollStat, type RollStat } from './rolls'
import { addDamageBonus } from './damage'

// Weapon data comes from the item catalog (src/data/), loaded at startup from an ItemSource
// (today: items/weapon/*.json, items/weapon/types/melee|ranged/*.json).
// Weapon types are prototypes. Each weapon
// names a `type`, inherits every field of it, and may override any field (e.g. javelin is a
// light_weapon that overrides isThrowable/throwRange).

/** Fields shared by every weapon type. */
type WeaponTypeBase = {
  key: string
  name: string
  /** Cost in copper pieces. */
  cost: number
  damage: string
  /** Bonus to attack rolls (the enchantment is added on top; see weaponAttackBonus). */
  atk: number
  /** Weight in pounds. */
  weight: number
  /** Magic bonus: added to both attack rolls and damage. */
  enchantment: number
  special: string[]
  /**
   * Stats the attack roll may use; the one with the highest modifier is used (e.g. light weapons:
   * strength or dexterity). Optional in the data; see defaultAttackStats.
   */
  attack_roll_stat?: string[]
}

export type MeleeWeaponType = WeaponTypeBase & {
  isLight: boolean
  isThrowable: boolean
  throwRange: number
}

export type RangedWeaponType = WeaponTypeBase & {
  range: number
}

export type WeaponType =
  | (MeleeWeaponType & { category: 'melee' })
  | (RangedWeaponType & { category: 'ranged' })

/** A shop weapon with all inherited fields filled in. */
export type ResolvedWeapon = Omit<WeaponTypeBase, 'key' | 'name'> & {
  key: string
  name: string
  /** Key of the weapon type it inherits from. */
  type: string
  typeName: string
  category: 'melee' | 'ranged'
  isLight: boolean
  isThrowable: boolean
  /** Throwing range in feet (melee weapons), 0 if not throwable. */
  throwRange: number
  /** Firing range in feet (ranged weapons), 0 for melee. */
  range: number
  /** Never empty: falls back to defaultAttackStats when the data has none. */
  attack_roll_stat: RollStat[]
}

/** When a weapon and its type list no attack_roll_stat: melee → strength, ranged → dexterity. */
export const defaultAttackStats = (category: 'melee' | 'ranged'): RollStat[] =>
  category === 'melee' ? ['strength'] : ['dexterity']

function toAttackStats(
  stats: readonly string[] | undefined,
  category: 'melee' | 'ranged',
  key: string,
): RollStat[] {
  if (!stats?.length) return defaultAttackStats(category)
  return stats.map((s) => {
    if (!isRollStat(s)) throw new Error(`Weapon "${key}": unknown attack_roll_stat "${s}"`)
    return s
  })
}

export type WeaponEntry = { key: string; name: string; type: string } & Partial<
  Omit<MeleeWeaponType & RangedWeaponType, 'key' | 'name'>
>

/**
 * Inherit the type's fields, then apply the weapon's own overrides. Null if the type is unknown.
 * `types` defaults to the loaded catalog's weapon types.
 */
export function resolveWeapon(
  entry: WeaponEntry,
  types: ReadonlyMap<string, WeaponType> = getItemCatalog().weaponTypeIndex,
): ResolvedWeapon | null {
  const type = types.get(entry.type)
  if (!type) return null
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { key: _typeKey, name: typeName, ...inherited } = type
  const { type: typeKey, ...own } = entry
  const merged = { isLight: false, isThrowable: false, throwRange: 0, range: 0, ...inherited, ...own }
  return {
    ...merged,
    type: typeKey,
    typeName,
    attack_roll_stat: toAttackStats(merged.attack_roll_stat, merged.category, merged.key),
  }
}

/** All weapon types (melee and ranged), from the item catalog. */
export const allWeaponTypes = (): readonly WeaponType[] => getItemCatalog().weaponTypes
/** Every shop weapon, resolved, from the item catalog. */
export const allWeapons = (): readonly ResolvedWeapon[] => getItemCatalog().weapons
/** A shop weapon by key (O(1)). */
export const findWeapon = (key: string): ResolvedWeapon | undefined =>
  getItemCatalog().weaponIndex.get(key)

/** "60' thrown", "160'", or "—". */
export function describeRange(w: ResolvedWeapon): string {
  if (w.category === 'ranged') return `${w.range}'`
  if (w.isThrowable) return `${w.throwRange}' thrown`
  return '—'
}

/** A weapon's total bonus to attack rolls: its own `atk` plus its enchantment. */
export const weaponAttackBonus = (w: Pick<ResolvedWeapon, 'atk' | 'enchantment'>) =>
  w.atk + w.enchantment

/** A weapon's damage before any class cap, enchantment included, e.g. "1d8+1". */
export const enchantedDamage = (w: Pick<ResolvedWeapon, 'damage' | 'enchantment'>) =>
  addDamageBonus(w.damage, w.enchantment)
