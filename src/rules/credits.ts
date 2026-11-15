import { ICON_CATEGORIES, type IconCategory } from './icons'

/**
 * The in-app credits (Credits tab). The icon credits are read from public/icons/<category>/CREDITS.md, the
 * single source of truth (one table row per icon file), so adding an icon and its CREDITS row is enough.
 */

/** One icon credit: a row of a CREDITS.md table. */
export type IconCredit = { file: string; icon: string; author: string; url: string }

/**
 * Reads the icon rows of a CREDITS.md table:
 * `| \`sword.svg\` | broadsword | Lorc | https://game-icons.net/1x1/lorc/broadsword.html |`.
 * The header and separator rows, and anything that isn't a 4-column row with a URL, are skipped.
 */
export function parseCreditsTable(markdown: string): IconCredit[] {
  const rows: IconCredit[] = []
  for (const line of markdown.split(/\r?\n/)) {
    const cells = line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
    if (cells.length !== 4) continue
    const [file, icon, author, url] = cells
    if (!/^https?:\/\//.test(url)) continue
    rows.push({ file: file.replace(/`/g, ''), icon, author, url })
  }
  return rows
}

/** Authors with how many icons each, most first (then by name). */
export function creditsByAuthor(credits: readonly IconCredit[]): { author: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const c of credits) counts.set(c.author, (counts.get(c.author) ?? 0) + 1)
  return [...counts]
    .map(([author, count]) => ({ author, count }))
    .sort((a, b) => b.count - a.count || a.author.localeCompare(b.author))
}

export const ICON_CATEGORY_LABELS: Record<IconCategory, string> = {
  weapons: 'Weapons',
  armors: 'Armor',
  potions: 'Potions',
  gear: 'Gear and commodities',
  services: 'Services',
  specialists: 'Specialists',
  scrolls: 'Scrolls',
  spells: 'Spells',
  monsters: 'Monsters',
}

/** Every icon category, in display order. */
export const CREDIT_CATEGORIES: readonly IconCategory[] = ICON_CATEGORIES
