import { createEmptyCharacter, type Character } from '../character/character'
import type { ModifierSystem } from '../rules/abilityModifiers'
import type { SaveStore } from './store'

/** Everything the character sheet persists. */
export type SavedSheet = {
  character: Character
  modSystem: ModifierSystem
}

export const SHEET_SLOT = 'sheet'
/**
 * Save format version. Bump it when a change can't be handled by "missing fields get defaults"
 * (e.g. a renamed field), and convert old versions in readSheet.
 */
export const SHEET_SAVE_VERSION = 1

type Envelope = { version: number; savedAt: string; data: unknown }

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * Fills `defaults` with values from `saved` that have the same shape (same typeof, array vs not;
 * nulls are allowed where the default is null or a number). Unknown or mistyped fields are dropped,
 * and fields added since the save was made keep their defaults. Nested plain objects merge recursively.
 */
function mergeOver<T extends Record<string, unknown>>(defaults: T, saved: unknown): T {
  if (!isObject(saved)) return defaults
  const result: Record<string, unknown> = { ...defaults }
  for (const [key, def] of Object.entries(defaults)) {
    if (!(key in saved)) continue
    const value = saved[key]
    if (isObject(def)) result[key] = mergeOver(def, value)
    else if (Array.isArray(def)) result[key] = Array.isArray(value) ? value : def
    else if (def === null || typeof def === 'number')
      result[key] = value === null || typeof value === 'number' ? value : def
    else if (typeof value === typeof def) result[key] = value
  }
  return result as T
}

export const defaultSheet = (): SavedSheet => ({
  character: createEmptyCharacter(),
  modSystem: 'scarletHeroes',
})

/** Turns stored data into a sheet, tolerating old or damaged saves. Null if there is nothing usable. */
export function readSheet(stored: unknown): SavedSheet | null {
  if (!isObject(stored) || typeof stored.version !== 'number' || !isObject(stored.data)) return null
  if (stored.version > SHEET_SAVE_VERSION) {
    console.warn(`Sheet save is from a newer version (${stored.version}); ignoring it`)
    return null
  }
  const defaults = defaultSheet()
  const data = stored.data
  return {
    character: mergeOver(defaults.character, data.character),
    modSystem:
      data.modSystem === 'scarletHeroes' || data.modSystem === 'basicFantasy'
        ? data.modSystem
        : defaults.modSystem,
  }
}

export async function loadSheet(store: SaveStore): Promise<SavedSheet | null> {
  return readSheet(await store.load(SHEET_SLOT))
}

export async function saveSheet(store: SaveStore, sheet: SavedSheet): Promise<void> {
  const envelope: Envelope = {
    version: SHEET_SAVE_VERSION,
    savedAt: new Date().toISOString(),
    data: sheet,
  }
  await store.save(SHEET_SLOT, envelope)
}
