import { mergeDataFiles } from '../rules/dataFiles'
import {
  resolveDungeonData,
  type Denizen,
  type DenizenOrigin,
  type DungeonCategory,
  type DungeonData,
  type DungeonTypeEntry,
  type FeatureLine,
  type FeatureNature,
  type RoleEntry,
  type RoomEntry,
  type SizeEntry,
  type SpecialAbility,
  type SpecificFeature,
} from '../rules/dungeonData'
import placeholder from './dungeon/denizens_placeholder.json'

/**
 * Dungeon data (dungeon/README.md), bundled at build time. The denizen table is the user's private Scarlet Heroes
 * transcription (`ref/sh/dungeon_denizens.json`, gitignored) when present; otherwise our original placeholder.
 * ⚠ A build made on the user's machine bundles the private table: a public release must be built without `ref/`.
 */
const merge = <T extends { key: string }>(files: Record<string, unknown>, label: string) => mergeDataFiles<T>(files, label)

const privateFiles = import.meta.glob('../../ref/sh/dungeon_denizens.json', { eager: true, import: 'default' })
const privateRaw = Object.values(privateFiles)[0] as { denizens?: Denizen[] } | undefined

let data: DungeonData | null = null

function load(): DungeonData {
  const base = {
    categories: merge<DungeonCategory>(import.meta.glob('../../dungeon/category/*.json', { eager: true, import: 'default' }), 'Dungeon categories'),
    types: merge<DungeonTypeEntry>(import.meta.glob('../../dungeon/type/*.json', { eager: true, import: 'default' }), 'Dungeon types'),
    rooms: merge<RoomEntry>(import.meta.glob('../../dungeon/room/*.json', { eager: true, import: 'default' }), 'Dungeon rooms'),
    sizes: merge<SizeEntry>(import.meta.glob('../../dungeon/size/*.json', { eager: true, import: 'default' }), 'Dungeon sizes'),
    roles: merge<RoleEntry>(import.meta.glob('../../dungeon/role/*.json', { eager: true, import: 'default' }), 'Dungeon roles'),
    natures: merge<FeatureNature>(
      import.meta.glob('../../dungeon/feature/nature/*.json', { eager: true, import: 'default' }),
      'Feature natures',
    ),
    qualities: merge<FeatureLine>(
      import.meta.glob('../../dungeon/feature/quality/*.json', { eager: true, import: 'default' }),
      'Feature qualities',
    ),
    motivations: merge<FeatureLine>(
      import.meta.glob('../../dungeon/feature/motivation/*.json', { eager: true, import: 'default' }),
      'Feature motivations',
    ),
    specific: merge<SpecificFeature>(
      import.meta.glob('../../dungeon/feature/specific/*.json', { eager: true, import: 'default' }),
      'Specific features',
    ),
    abilities: merge<SpecialAbility>(
      import.meta.glob('../../dungeon/special_ability/*.json', { eager: true, import: 'default' }),
      'Special abilities',
    ),
  }
  const withDenizens = (denizens: readonly Denizen[], denizenOrigin: DenizenOrigin) =>
    resolveDungeonData({ ...base, denizens, denizenOrigin })
  if (privateRaw?.denizens) {
    try {
      return withDenizens(privateRaw.denizens, 'private')
    } catch (err) {
      console.error('ref/sh/dungeon_denizens.json is invalid; using the placeholder denizens', err)
    }
  }
  return withDenizens(placeholder.denizens as Denizen[], 'placeholder')
}

/** The dungeon data (loaded on first use). */
export function dungeonData(): DungeonData {
  data ??= load()
  return data
}
