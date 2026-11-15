import { resolveEventTables, type EventTables } from '../rules/events'
import placeholder from './wilderness/events_placeholder.json'

/**
 * The wilderness event tables. The user's private Scarlet Heroes transcription (`ref/sh/wilderness_events.json`,
 * gitignored) is used when present; otherwise our original placeholder. ⚠ A build made on the user's machine
 * bundles the private tables: a public release must be built without `ref/`.
 */
export type EventTablesOrigin = 'private' | 'placeholder'

// An empty glob (no private file) is fine.
const privateFiles = import.meta.glob('../../ref/sh/wilderness_events.json', { eager: true, import: 'default' })
const privateRaw = Object.values(privateFiles)[0]

let tables: { tables: EventTables; origin: EventTablesOrigin } | null = null

function load(): { tables: EventTables; origin: EventTablesOrigin } {
  if (privateRaw !== undefined) {
    try {
      return { tables: resolveEventTables(privateRaw), origin: 'private' }
    } catch (err) {
      console.error('ref/sh/wilderness_events.json is invalid; using the placeholder events', err)
    }
  }
  return { tables: resolveEventTables(placeholder), origin: 'placeholder' }
}

export function wildernessEvents(): EventTables {
  tables ??= load()
  return tables.tables
}

export function wildernessEventsOrigin(): EventTablesOrigin {
  tables ??= load()
  return tables.origin
}

export const placeholderEvents = (): EventTables => resolveEventTables(placeholder)
