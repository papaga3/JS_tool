/** Token images (portraits like minis) for monsters, foes and heroes: PNG paths relative to public/assets/. */

/** A token path is relative to public/assets/: folders of [a-z0-9_-], ending in .png. */
export const isTokenPath = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-z0-9_-]+(\/[a-z0-9_-]+)*\.png$/i.test(v)

/** The URL of a token path (or of `fallback` when it isn't one). `base` is Vite's BASE_URL ("/" by default). */
export function tokenUrl(token: string | null | undefined, fallback: string, base: string): string {
  const path = isTokenPath(token) ? token : fallback
  return `${base.endsWith('/') ? base : `${base}/`}assets/${path}`
}

/** The hero's token when their class has none (or there is no class yet): a plain human (DCSS tiles, CC0; "temp"). */
export const DEFAULT_HERO_TOKEN = 'dcss_tiles/monster/human_new.png'

export const heroTokenUrl = (token: string | null | undefined, base: string = import.meta.env.BASE_URL): string =>
  tokenUrl(token, DEFAULT_HERO_TOKEN, base)

/** The URL of any art path under public/assets/ (map tiles, decor). */
export const assetUrl = (path: string, base: string = import.meta.env.BASE_URL): string =>
  tokenUrl(path, 'dcss_tiles/dungeon/unseen.png', base)
