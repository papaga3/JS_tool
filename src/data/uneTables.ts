import { resolveUneTables, type UneTables } from '../rules/une'
import placeholderJson from './une/placeholder.json'

/**
 * The NPC generator's word tables (see src/data/une/README.md). The user's private UNE transcription
 * (`ref/une/une.json`, gitignored) is used when present; otherwise the committed original placeholder.
 * Loaded once at startup (main.tsx), then read synchronously with `uneTables()`.
 */
export type UneTablesOrigin = 'private' | 'placeholder'

let loaded: { tables: UneTables; origin: UneTablesOrigin } | null = null

export const placeholderUneTables = (): UneTables => resolveUneTables(placeholderJson)

export async function loadUneTables(): Promise<void> {
  // An empty glob (no private file) is fine: the build doesn't need it.
  const files = import.meta.glob('../../ref/une/*.json', { import: 'default' })
  const loaders = Object.keys(files)
    .sort()
    .map((k) => files[k])
  if (loaders.length > 0) {
    loaded = { tables: resolveUneTables(await loaders[0]()), origin: 'private' }
    if (loaders.length > 1) console.warn('ref/une/ has several JSON files; only the first is used')
  } else {
    loaded = { tables: placeholderUneTables(), origin: 'placeholder' }
  }
}

export function uneTables(): UneTables {
  if (!loaded) throw new Error('UNE tables are not loaded yet (call loadUneTables at startup)')
  return loaded.tables
}

export function uneTablesOrigin(): UneTablesOrigin {
  if (!loaded) throw new Error('UNE tables are not loaded yet (call loadUneTables at startup)')
  return loaded.origin
}
