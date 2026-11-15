import { mergeDataFiles } from '../rules/dataFiles'

/**
 * Where item data comes from. The app never reads item files directly: it asks an ItemSource once
 * at startup (loadItemCatalog) and works from the in-memory catalog afterwards.
 *
 * Today the source is the JSON files in items/ (and traits/, which also goes through here). A database source (e.g. SQLite, see CLAUDE.md)
 * only has to return the same RawItemData; change `itemSource` below to switch.
 */
export type RawEntry = { key: string } & Record<string, unknown>

/** Unresolved entries, exactly as authored (weapons/armors still name their `type`). */
export type RawItemData = {
  meleeWeaponTypes: RawEntry[]
  rangedWeaponTypes: RawEntry[]
  weapons: RawEntry[]
  armorTypes: RawEntry[]
  armors: RawEntry[]
  specialists: RawEntry[]
  services: RawEntry[]
  gear: RawEntry[]
  potions: RawEntry[]
  /** Not items, but loaded the same way (user decision). */
  traits: RawEntry[]
  /** Spells (spells/*.json): not items either, but scrolls may carry them later. */
  spells: RawEntry[]
  /** Monsters (monsters/*.json, Scarlet Heroes format): not items, loaded the same way. */
  monsters: RawEntry[]
  /**
   * Where monsters live (monsters/spawn/*.json: `key` = a monster's key, plus `terrains`, `encounter_level`,
   * `frequency`), merged into the monsters at load. Kept apart because the BFRPG spawn data is OGL 1.0a.
   */
  monsterSpawns: RawEntry[]
  /** Terrain types (terrain/*.json): battle maps now, the world map and dungeons later. */
  terrains: RawEntry[]
  /** Food for world-map travel (items/food/*.json). */
  food: RawEntry[]
}

export interface ItemSource {
  load(): Promise<RawItemData>
}

type LazyModules = Record<string, () => Promise<unknown>>

/** Loads every file of a folder glob, then merges them (duplicate keys throw; see mergeDataFiles). */
async function loadFolder(modules: LazyModules, label: string): Promise<RawEntry[]> {
  const loaded = await Promise.all(
    Object.entries(modules).map(async ([path, load]) => [path, await load()] as const),
  )
  return mergeDataFiles<RawEntry>(Object.fromEntries(loaded), label)
}

/**
 * Reads the JSON files in items/. Every .json file in a folder is included, so a new file such as
 * items/weapon/special_weapon.json needs no code change. The files are separate chunks fetched on
 * load (not eager), the way a database would be queried.
 */
export function createJsonItemSource(): ItemSource {
  return {
    async load() {
      // Vite requires each glob's options as an inline object literal.
      const [
        meleeWeaponTypes,
        rangedWeaponTypes,
        weapons,
        armorTypes,
        armors,
        specialists,
        services,
        gear,
        potions,
        traits,
        spells,
        monsters,
        monsterSpawns,
        terrains,
        food,
      ] =
        await Promise.all([
          loadFolder(
            import.meta.glob('../../items/weapon/types/melee/*.json', { import: 'default' }),
            'melee weapon types',
          ),
          loadFolder(
            import.meta.glob('../../items/weapon/types/ranged/*.json', { import: 'default' }),
            'ranged weapon types',
          ),
          loadFolder(
            import.meta.glob('../../items/weapon/*.json', { import: 'default' }),
            'weapons',
          ),
          loadFolder(
            import.meta.glob('../../items/armor/types/*.json', { import: 'default' }),
            'armor types',
          ),
          loadFolder(
            import.meta.glob('../../items/armor/*.json', { import: 'default' }),
            'armors',
          ),
          loadFolder(
            import.meta.glob('../../items/specialist/*.json', { import: 'default' }),
            'specialists',
          ),
          loadFolder(
            import.meta.glob('../../items/services/*.json', { import: 'default' }),
            'services',
          ),
          loadFolder(
            import.meta.glob('../../items/gear_and_commodity/*.json', { import: 'default' }),
            'gear',
          ),
          loadFolder(
            import.meta.glob('../../items/potion/*.json', { import: 'default' }),
            'potions',
          ),
          loadFolder(
            import.meta.glob('../../traits/*.json', { import: 'default' }),
            'traits',
          ),
          loadFolder(
            import.meta.glob('../../spells/*.json', { import: 'default' }),
            'spells',
          ),
          loadFolder(
            import.meta.glob('../../monsters/*.json', { import: 'default' }),
            'monsters',
          ),
          loadFolder(
            import.meta.glob('../../monsters/spawn/*.json', { import: 'default' }),
            'monster spawns',
          ),
          loadFolder(
            import.meta.glob('../../terrain/*.json', { import: 'default' }),
            'terrains',
          ),
          loadFolder(
            import.meta.glob('../../items/food/*.json', { import: 'default' }),
            'food',
          ),
        ])
      return {
        meleeWeaponTypes,
        rangedWeaponTypes,
        weapons,
        armorTypes,
        armors,
        specialists,
        services,
        gear,
        potions,
        traits,
        spells,
        monsters,
        monsterSpawns,
        terrains,
        food,
      }
    },
  }
}

/** The app's item source: the one place to change when items move to a database. */
export const itemSource: ItemSource = createJsonItemSource()
