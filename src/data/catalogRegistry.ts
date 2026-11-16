import type { ArmorType, ResolvedArmor } from '../rules/armor'
import type { SpecialistDefinition } from '../rules/specialists'
import type { ServiceDefinition } from '../rules/services'
import type { ResolvedGear } from '../rules/gear'
import type { ResolvedPotion } from '../rules/potions'
import type { ResolvedSpell } from '../rules/spells'
import type { Monster } from '../rules/monsters'
import type { TerrainType } from '../rules/terrains'
import type { FoodItem } from '../rules/food'
import type { ResolvedMagicItem } from '../rules/magicItems'
import type { TraitDefinition } from '../rules/traits'
import type { ResolvedWeapon, WeaponType } from '../rules/weapons'

/**
 * The item catalog: every item the game knows, resolved (types inherited) and indexed by key.
 * Built once at startup from an ItemSource (see itemSource.ts / itemCatalog.ts), then read
 * synchronously by the rules and UI through accessors such as allWeapons() / findWeapon().
 */
export type ItemCatalog = {
  weaponTypes: readonly WeaponType[]
  weaponTypeIndex: ReadonlyMap<string, WeaponType>
  weapons: readonly ResolvedWeapon[]
  weaponIndex: ReadonlyMap<string, ResolvedWeapon>
  armorTypes: readonly ArmorType[]
  armorTypeIndex: ReadonlyMap<string, ArmorType>
  armors: readonly ResolvedArmor[]
  armorIndex: ReadonlyMap<string, ResolvedArmor>
  specialists: readonly SpecialistDefinition[]
  specialistIndex: ReadonlyMap<string, SpecialistDefinition>
  services: readonly ServiceDefinition[]
  serviceIndex: ReadonlyMap<string, ServiceDefinition>
  gear: readonly ResolvedGear[]
  gearIndex: ReadonlyMap<string, ResolvedGear>
  potions: readonly ResolvedPotion[]
  potionIndex: ReadonlyMap<string, ResolvedPotion>
  traits: readonly TraitDefinition[]
  traitIndex: ReadonlyMap<string, TraitDefinition>
  spells: readonly ResolvedSpell[]
  spellIndex: ReadonlyMap<string, ResolvedSpell>
  monsters: readonly Monster[]
  monsterIndex: ReadonlyMap<string, Monster>
  terrains: readonly TerrainType[]
  terrainIndex: ReadonlyMap<string, TerrainType>
  food: readonly FoodItem[]
  foodIndex: ReadonlyMap<string, FoodItem>
  magicItems: readonly ResolvedMagicItem[]
  magicItemIndex: ReadonlyMap<string, ResolvedMagicItem>
}

let current: ItemCatalog | null = null

export function setItemCatalog(catalog: ItemCatalog): void {
  current = catalog
}

/** The loaded catalog. Throws if called before startup loading finished (a programming error). */
export function getItemCatalog(): ItemCatalog {
  if (!current) throw new Error('Item catalog used before it was loaded (see loadItemCatalog)')
  return current
}
