/**
 * Icons (game-icons.net, CC BY 3.0; see public/icons/<category>/CREDITS.md). One SVG per item or spell key:
 * `public/icons/<category>/<key>.svg`, served at `<base>icons/<category>/<key>.svg`. Spell scrolls all share
 * `scrolls/scroll.svg`. **Monsters are different:** many share an icon, so the files are named after the icon
 * ("wolf-head") and each monster names its icon in its `icon` field. Without a file, no icon is shown.
 */
export const ICON_CATEGORIES = [
  'weapons',
  'armors',
  'potions',
  'gear',
  'services',
  'specialists',
  'scrolls',
  'spells',
  'monsters',
] as const
export type IconCategory = (typeof ICON_CATEGORIES)[number]

/** The one icon every spell scroll uses. */
export const SCROLL_ICON_KEY = 'scroll'

/** The icon's URL for an item. `base` is the app's base URL (Vite's BASE_URL, "/" by default). */
export function itemIconUrl(category: IconCategory, key: string, base: string = import.meta.env.BASE_URL): string {
  return `${base.endsWith('/') ? base : `${base}/`}icons/${category}/${encodeURIComponent(key)}.svg`
}
