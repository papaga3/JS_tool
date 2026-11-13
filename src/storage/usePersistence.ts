import { useEffect, useRef, useState } from 'react'
import { saveStore, type SaveStore } from './store'

/** Wait this long after the last change before writing, so typing doesn't save on every key. */
export const AUTOSAVE_DELAY_MS = 400

export type PersistenceStatus = 'loading' | 'ready' | 'error'

type Options<T> = {
  /** The current value to save (pass a memoized/stable object). */
  value: T
  load: (store: SaveStore) => Promise<T | null>
  save: (store: SaveStore, value: T) => Promise<void>
  /** Called once with the loaded value, if there was one. */
  restore: (saved: T) => void
  label: string
  store?: SaveStore
}

/**
 * Restores a saved value once on mount, then autosaves `value` whenever it changes. Nothing is
 * saved until loading has finished, so the initial empty value can't overwrite a save.
 */
export function usePersistence<T>({
  value,
  load,
  save,
  restore,
  label,
  store = saveStore,
}: Options<T>): PersistenceStatus {
  const [loaded, setLoaded] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  // Latest callbacks, without re-running the effects when their identity changes.
  const latest = useRef({ load, save, restore, label })
  useEffect(() => {
    latest.current = { load, save, restore, label }
  })

  useEffect(() => {
    let cancelled = false
    latest.current
      .load(store)
      .then((saved) => {
        if (!cancelled && saved !== null) latest.current.restore(saved)
      })
      .catch((err: unknown) => console.error(`Could not load the saved ${latest.current.label}`, err))
      // Even after a bad load, allow saving: new work shouldn't be lost because an old save was bad.
      .finally(() => {
        if (!cancelled) setLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [store])

  useEffect(() => {
    if (!loaded) return
    const timer = setTimeout(() => {
      latest.current.save(store, value).then(
        () => setSaveFailed(false),
        (err: unknown) => {
          console.error(`Could not save the ${latest.current.label}`, err)
          setSaveFailed(true)
        },
      )
    }, AUTOSAVE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [value, store, loaded])

  return !loaded ? 'loading' : saveFailed ? 'error' : 'ready'
}
