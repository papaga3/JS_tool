import { saveStore, type SaveStore } from './store'
import { loadSheet, saveSheet, type SavedSheet } from './sheetSave'
import { usePersistence, type PersistenceStatus } from './usePersistence'

export { AUTOSAVE_DELAY_MS, type PersistenceStatus } from './usePersistence'

/** Restores the saved sheet on mount, then autosaves it (see usePersistence). */
export function useSheetPersistence(
  sheet: SavedSheet,
  restore: (saved: SavedSheet) => void,
  store: SaveStore = saveStore,
): PersistenceStatus {
  return usePersistence({ value: sheet, load: loadSheet, save: saveSheet, restore, label: 'sheet', store })
}
