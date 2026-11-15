import { isRect, type Rect } from '../rules/windowRect'
import type { SaveStore } from './store'

/** Saving the app layout: which map tab is shown and where the floating character sheet is. */
export const LAYOUT_SLOT = 'layout'
export const LAYOUT_SAVE_VERSION = 1

export const MAP_VIEWS = ['world', 'location'] as const
export type MapView = (typeof MAP_VIEWS)[number]

export type Layout = {
  view: MapView
  sheetOpen: boolean
  /** Null until the window is first placed (then it gets a default place for the screen). */
  sheetRect: Rect | null
  /** The dice roller window. */
  diceOpen: boolean
  diceRect: Rect | null
}

export const DEFAULT_LAYOUT: Layout = { view: 'location', sheetOpen: true, sheetRect: null, diceOpen: false, diceRect: null }

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

export function readLayout(stored: unknown): Layout | null {
  if (!isObject(stored) || typeof stored.version !== 'number' || stored.version > LAYOUT_SAVE_VERSION) return null
  const { data } = stored
  if (!isObject(data)) return null
  return {
    view: (MAP_VIEWS as readonly unknown[]).includes(data.view) ? (data.view as MapView) : DEFAULT_LAYOUT.view,
    sheetOpen: typeof data.sheetOpen === 'boolean' ? data.sheetOpen : DEFAULT_LAYOUT.sheetOpen,
    sheetRect: isRect(data.sheetRect) ? data.sheetRect : null,
    diceOpen: typeof data.diceOpen === 'boolean' ? data.diceOpen : DEFAULT_LAYOUT.diceOpen,
    diceRect: isRect(data.diceRect) ? data.diceRect : null,
  }
}

export async function loadLayout(store: SaveStore): Promise<Layout | null> {
  return readLayout(await store.load(LAYOUT_SLOT))
}

export async function saveLayout(store: SaveStore, layout: Layout): Promise<void> {
  await store.save(LAYOUT_SLOT, { version: LAYOUT_SAVE_VERSION, savedAt: new Date().toISOString(), data: layout })
}
