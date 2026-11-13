import { indexByKey } from '../rules/dataFiles'
import {
  resolveWeapon,
  type MeleeWeaponType,
  type RangedWeaponType,
  type WeaponEntry,
  type WeaponType,
} from '../rules/weapons'
import { resolveArmor, type ArmorEntry, type ArmorType } from '../rules/armor'
import { unknownRollTypes, type SpecialistDefinition } from '../rules/specialists'
import { resolveTrait, type TraitDefinition, type TraitEntry } from '../rules/traits'
import { resolveService, type ServiceEntry } from '../rules/services'
import { resolveGear, type GearEntry } from '../rules/gear'
import { resolvePotion, type PotionEntry } from '../rules/potions'
import { knownSpellLists, resolveSpell, type SpellEntry } from '../rules/spells'
import { setItemCatalog, type ItemCatalog } from './catalogRegistry'
import { itemSource, type ItemSource, type RawItemData } from './itemSource'

/**
 * Resolves raw item data into a catalog: weapons and armors inherit their type's fields, and
 * everything is indexed by key. Entries naming an unknown type are skipped with a warning.
 * Throws on data errors that would make the shop wrong (a type that is both melee and ranged).
 */
export function buildItemCatalog(raw: RawItemData): ItemCatalog {
  // The JSON shapes are checked loosely here; resolveWeapon validates attack stats.
  const melee = raw.meleeWeaponTypes as unknown as MeleeWeaponType[]
  const ranged = raw.rangedWeaponTypes as unknown as RangedWeaponType[]
  const meleeKeys = new Set(melee.map((t) => t.key))
  const both = ranged.find((t) => meleeKeys.has(t.key))
  if (both) throw new Error(`weapon type "${both.key}" is both melee and ranged`)

  const weaponTypes: WeaponType[] = [
    ...melee.map((t) => ({ ...t, category: 'melee' as const })),
    ...ranged.map((t) => ({ ...t, category: 'ranged' as const })),
  ]
  const weaponTypeIndex = indexByKey(weaponTypes)
  const weapons = resolveAll(raw.weapons as unknown as WeaponEntry[], 'weapon', (e) =>
    resolveWeapon(e, weaponTypeIndex),
  )

  const armorTypes = raw.armorTypes as unknown as ArmorType[]
  const armorTypeIndex = indexByKey(armorTypes)
  const armors = resolveAll(raw.armors as unknown as ArmorEntry[], 'armor', (e) =>
    resolveArmor(e, armorTypeIndex),
  )

  const specialists = raw.specialists as unknown as SpecialistDefinition[]
  const unknownRolls = unknownRollTypes(specialists)
  if (unknownRolls.length) console.warn(`specialists: unknown roll types: ${unknownRolls.join(', ')}`)

  const services = (raw.services as unknown as ServiceEntry[]).map(resolveService)
  const gear = resolveAll(raw.gear as unknown as GearEntry[], 'gear', resolveGear)
  const potions = (raw.potions as unknown as PotionEntry[]).map(resolvePotion)
  const traits: TraitDefinition[] = (raw.traits as unknown as TraitEntry[]).map((e) => resolveTrait(e))
  const spellLists = knownSpellLists()
  const spells = (raw.spells as unknown as SpellEntry[]).map((e) => resolveSpell(e, spellLists))

  return {
    weaponTypes,
    weaponTypeIndex,
    weapons,
    weaponIndex: indexByKey(weapons),
    armorTypes,
    armorTypeIndex,
    armors,
    armorIndex: indexByKey(armors),
    specialists,
    specialistIndex: indexByKey(specialists),
    services,
    serviceIndex: indexByKey(services),
    gear,
    gearIndex: indexByKey(gear),
    potions,
    potionIndex: indexByKey(potions),
    traits,
    traitIndex: indexByKey(traits),
    spells,
    spellIndex: indexByKey(spells),
  }
}

function resolveAll<E extends { key: string; type: string }, R>(
  entries: readonly E[],
  noun: string,
  resolve: (e: E) => R | null,
): R[] {
  const result: R[] = []
  for (const e of entries) {
    const resolved = resolve(e)
    if (resolved) result.push(resolved)
    else console.warn(`${noun} "${e.key}" has unknown type "${e.type}"; skipped`)
  }
  return result
}

/** Loads items from `source` and makes them the app's catalog. Call once at startup. */
export async function loadItemCatalog(source: ItemSource = itemSource): Promise<ItemCatalog> {
  const catalog = buildItemCatalog(await source.load())
  setItemCatalog(catalog)
  return catalog
}

