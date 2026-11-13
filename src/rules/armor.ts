import { getItemCatalog } from '../data/catalogRegistry'

// Armor data comes from the item catalog (src/data/), loaded at startup from an ItemSource
// (today: items/armor/*.json and items/armor/types/*.json).
// Armor types are prototypes; each armor names a
// `type`, inherits every field of it, and may override any field — same model as weapons.

export type ArmorType = {
  key: string
  name: string
  /** Base Armor Class while worn. 0 for shields (they only add bonus_AC). */
  AC: number
  /** Added on top of the base AC (shields, enchantments). */
  bonus_AC: number
  /** Weight in pounds; counts against carrying capacity. */
  weight: number
  /** Cost in copper pieces. */
  cost: number
  /** Whether the wearer's DEX modifier applies while this armor is worn. */
  applyDexBonus: boolean
}

export type ResolvedArmor = ArmorType & {
  /** Key of the armor type it inherits from. */
  type: string
  typeName: string
}

/** Armor Class of a hero wearing no body armor (DEX still applies). */
export const DEFAULT_AC = 11

/** Rule of thumb for new armor: ≤ 30 lb lets DEX apply, heavier armor doesn't. Shields never do. */
export const DEX_BONUS_MAX_WEIGHT_LB = 30
export function dexBonusRuleOfThumb(weightLb: number, isShield: boolean): boolean {
  return !isShield && weightLb <= DEX_BONUS_MAX_WEIGHT_LB
}

export type ArmorEntry = { key: string; name: string; type: string } & Partial<
  Omit<ArmorType, 'key' | 'name'>
>

/** Inherit the type's fields, then apply the armor's overrides. `types` defaults to the catalog's. */
export function resolveArmor(
  entry: ArmorEntry,
  types: ReadonlyMap<string, ArmorType> = getItemCatalog().armorTypeIndex,
): ResolvedArmor | null {
  const type = types.get(entry.type)
  if (!type) return null
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { key: _typeKey, name: typeName, ...inherited } = type
  const { type: typeKey, ...own } = entry
  return { ...inherited, ...own, type: typeKey, typeName }
}

/** All armor types, from the item catalog. */
export const allArmorTypes = (): readonly ArmorType[] => getItemCatalog().armorTypes
/** Every shop armor, resolved, from the item catalog. */
export const allArmors = (): readonly ResolvedArmor[] => getItemCatalog().armors
/** A shop armor by key (O(1)). */
export const findArmor = (key: string): ResolvedArmor | undefined =>
  getItemCatalog().armorIndex.get(key)

/**
 * Equipment slot: body armor sets the base AC (AC > 0); shields (AC 0) only add bonus_AC.
 * One item may be equipped per slot.
 */
export type ArmorSlot = 'body' | 'shield'
export function armorSlot(armor: { AC: number }): ArmorSlot {
  return armor.AC > 0 ? 'body' : 'shield'
}

export type ArmorClassBreakdown = {
  total: number
  /** Body armor AC, or DEFAULT_AC when unarmored. */
  base: number
  /** Sum of bonus_AC from equipped items plus other bonuses (effects). */
  bonus: number
  /** DEX modifier actually applied (0 if the body armor blocks it). */
  dex: number
  dexApplies: boolean
}

/**
 * AC = (equipped body armor AC, or 11) + bonus AC (equipped items' bonus_AC + other bonuses)
 *      + DEX modifier — added once, only if unarmored or the body armor has applyDexBonus.
 * Shields never decide whether DEX applies.
 */
export function computeArmorClass(
  equipped: readonly Pick<ArmorType, 'AC' | 'bonus_AC' | 'applyDexBonus'>[],
  dexMod: number,
  otherBonusAc = 0,
): ArmorClassBreakdown {
  const body = equipped.find((a) => armorSlot(a) === 'body')
  const base = body ? body.AC : DEFAULT_AC
  const bonus = equipped.reduce((sum, a) => sum + a.bonus_AC, 0) + otherBonusAc
  const dexApplies = body ? body.applyDexBonus : true
  const dex = dexApplies ? dexMod : 0
  return { total: base + bonus + dex, base, bonus, dex, dexApplies }
}
