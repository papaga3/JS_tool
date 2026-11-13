/**
 * The storage layer for save data (the hero, settings, later the adventure state).
 *
 * Everything that saves or loads goes through a SaveStore, never through localStorage directly, so
 * the backend can be swapped (e.g. for in-browser SQLite, see CLAUDE.md) by changing `saveStore`
 * below. The API is async because SQLite/IndexedDB backends are.
 *
 * Static game data (items/, classes/, traits/, rolls.json…) is NOT stored here: it stays in the
 * local JSON files bundled with the app.
 */
export interface SaveStore {
  /** The value saved in `slot`, or null if there is none (or it can't be read). */
  load(slot: string): Promise<unknown>
  save(slot: string, data: unknown): Promise<void>
  remove(slot: string): Promise<void>
  /** Names of all saved slots. */
  list(): Promise<string[]>
}

/** Key prefix, so our entries don't collide with anything else on the same origin. */
const PREFIX = 'solo-heroes:'

/**
 * A SaveStore over the Web Storage API (localStorage by default). Values are stored as JSON.
 * `storage` is injectable for tests.
 */
export function createWebStorageStore(storage: Storage = globalThis.localStorage): SaveStore {
  return {
    async load(slot) {
      const raw = storage.getItem(PREFIX + slot)
      if (raw === null) return null
      try {
        return JSON.parse(raw) as unknown
      } catch {
        console.warn(`Save slot "${slot}" is not valid JSON; ignoring it`)
        return null
      }
    },
    async save(slot, data) {
      storage.setItem(PREFIX + slot, JSON.stringify(data))
    },
    async remove(slot) {
      storage.removeItem(PREFIX + slot)
    },
    async list() {
      const slots: string[] = []
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i)
        if (key?.startsWith(PREFIX)) slots.push(key.slice(PREFIX.length))
      }
      return slots.sort()
    },
  }
}

/** An in-memory SaveStore (tests, or a fallback when localStorage is unavailable). */
export function createMemoryStore(): SaveStore {
  const data = new Map<string, string>()
  return {
    async load(slot) {
      const raw = data.get(slot)
      return raw === undefined ? null : (JSON.parse(raw) as unknown)
    },
    async save(slot, value) {
      data.set(slot, JSON.stringify(value))
    },
    async remove(slot) {
      data.delete(slot)
    },
    async list() {
      return [...data.keys()].sort()
    },
  }
}

/** The app's store: the one place to change when switching backends. */
export const saveStore: SaveStore =
  typeof globalThis.localStorage === 'undefined' ? createMemoryStore() : createWebStorageStore()
