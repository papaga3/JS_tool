import type { Sprite } from './terrains'
import type { Feature } from './world'

/**
 * World-map feature sprites: `pixel32_world_hex` first (user, 2026-11-15), a fallback marker otherwise.
 * Terrain sprites live on each terrain (terrain/*.json `world.sprite`).
 */
const SHEET = 'pixel32_world_hex/f32-xt.png'

const SETTLEMENT_SPRITES: Record<string, Sprite> = {
  metropolis: { sheet: SHEET, x: 198, y: 293, w: 15, h: 16 },
  town: { sheet: SHEET, x: 198, y: 314, w: 15, h: 13 },
  village: { sheet: SHEET, x: 67, y: 113, w: 11, h: 11 },
  hamlet: { sheet: SHEET, x: 67, y: 103, w: 11, h: 9 },
}

/** Feature-type markers used until a sprite or icon exists: a letter on a coloured disc. */
export const FEATURE_MARKERS: Record<Feature['type'], { letter: string; color: string }> = {
  ruin: { letter: 'R', color: '#7a5c3e' },
  natural: { letter: 'N', color: '#3f7f4f' },
  structure: { letter: 'S', color: '#6b6b8a' },
  settlement: { letter: 'T', color: '#a0692f' },
  dungeon: { letter: 'D', color: '#3b2a3f' },
}

export function featureSprite(f: Feature): Sprite | null {
  if (f.type === 'settlement') return SETTLEMENT_SPRITES[f.size ?? f.sub] ?? SETTLEMENT_SPRITES.hamlet
  return null
}

/** Every sheet the world map draws from (preloaded once). */
export const WORLD_SHEETS = [SHEET] as const
