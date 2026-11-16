import { mergeDataFiles } from '../rules/dataFiles'
import { resolveTreasureTables, type TreasureContext, type TreasureTables, type TreasureTablesRaw } from '../rules/treasure'
import { resolveFlavor, type FlavorEntry } from '../rules/valuables'
import placeholder from './treasure/treasure_placeholder.json'

/**
 * Treasure data (src/data/treasure/README.md), bundled at build time. The trove, object worth and magic type
 * tables are the user's private Scarlet Heroes transcription (`ref/sh/treasure.json`, gitignored) when present;
 * otherwise our original placeholder. Flavor names come from treasure/flavor/*.json (our own, public).
 * ⚠ A build made on the user's machine bundles the private tables: a public release must be built without `ref/`.
 */
const privateFiles = import.meta.glob('../../ref/sh/treasure.json', { eager: true, import: 'default' })
const privateRaw = Object.values(privateFiles)[0] as TreasureTablesRaw | undefined

let tables: TreasureTables | null = null
let flavor: FlavorEntry[] | null = null

function loadTables(): TreasureTables {
  if (privateRaw) {
    try {
      return resolveTreasureTables(privateRaw, 'private')
    } catch (err) {
      console.error('ref/sh/treasure.json is invalid; using the placeholder treasure tables', err)
    }
  }
  return resolveTreasureTables(placeholder as unknown as TreasureTablesRaw, 'placeholder')
}

/** The treasure tables (loaded on first use). */
export function treasureTables(): TreasureTables {
  tables ??= loadTables()
  return tables
}

/** Flavor names for valuables (loaded on first use). */
export function treasureFlavor(): readonly FlavorEntry[] {
  flavor ??= mergeDataFiles<{ key: string } & Record<string, unknown>>(
    import.meta.glob('../../treasure/flavor/*.json', { eager: true, import: 'default' }),
    'Treasure flavor',
  ).map(resolveFlavor)
  return flavor
}

/** Everything treasure rolls need, with the app's random numbers. */
export const treasureContext = (): TreasureContext => ({ tables: treasureTables(), flavor: treasureFlavor() })
