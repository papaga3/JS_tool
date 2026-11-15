// Vitest setup: load the item catalog from the real JSON source, as the app does at startup.
import { loadItemCatalog } from '../data/itemCatalog'

await loadItemCatalog()

