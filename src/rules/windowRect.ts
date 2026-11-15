/** Geometry for free-floating windows (the character sheet): position and size, kept on screen. */
export type Rect = { x: number; y: number; width: number; height: number }

export const MIN_WINDOW_WIDTH = 320
export const MIN_WINDOW_HEIGHT = 200
/** How much of the title bar must stay on screen so the window can always be dragged back. */
export const MIN_VISIBLE = 80

/**
 * Keeps a window usable inside a viewport: at least the minimum size, no bigger than the viewport,
 * the title bar never above the top edge, and at least MIN_VISIBLE px of it inside on every side.
 */
export function clampRect(r: Rect, viewport: { width: number; height: number }): Rect {
  const width = Math.round(Math.max(MIN_WINDOW_WIDTH, Math.min(r.width, viewport.width)))
  const height = Math.round(Math.max(MIN_WINDOW_HEIGHT, Math.min(r.height, viewport.height)))
  const x = Math.round(Math.min(Math.max(r.x, MIN_VISIBLE - width), viewport.width - MIN_VISIBLE))
  const y = Math.round(Math.min(Math.max(r.y, 0), viewport.height - MIN_VISIBLE / 2))
  return { x, y, width, height }
}

/** The default place for a window: centred, up to 1000 px wide, below `top` (the tab bar). */
export function defaultRect(viewport: { width: number; height: number }, top = 48): Rect {
  const width = Math.min(1000, viewport.width - 24)
  const height = Math.max(MIN_WINDOW_HEIGHT, viewport.height - top - 16)
  return clampRect({ x: (viewport.width - width) / 2, y: top, width, height }, viewport)
}

/** The default place for a small side window (the dice roller): at the right, below `top`. */
export function sideRect(viewport: { width: number; height: number }, width = 380, top = 48): Rect {
  const height = Math.min(640, viewport.height - top - 16)
  return clampRect({ x: viewport.width - width - 12, y: top, width, height }, viewport)
}

export const isRect = (v: unknown): v is Rect =>
  typeof v === 'object' &&
  v !== null &&
  (['x', 'y', 'width', 'height'] as const).every((k) => Number.isFinite((v as Record<string, unknown>)[k]))
