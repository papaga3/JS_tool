/** Anything listable in the shop's searchable/sortable tables. */
export type ShopItem = {
  name: string
  /** Key of the item's type (used by the type filter). */
  type: string
  typeName: string
  weight: number
  cost: number
}

export type ItemSortKey = 'weight' | 'cost'
export type SortDirection = 'asc' | 'desc'
export type ItemQuery = {
  /** Case-insensitive match against the item name and its type name. */
  search: string
  /** Type key, or '' for all types. */
  typeKey: string
  sort: { key: ItemSortKey; direction: SortDirection } | null
}

export const EMPTY_QUERY: ItemQuery = { search: '', typeKey: '', sort: null }

// Lowercased name + type name per item, computed once: shop items are static objects, and long
// lists would otherwise re-lowercase every name on each keystroke. The newline separator stops a
// search from matching across the two fields.
const searchTextCache = new WeakMap<ShopItem, string>()
function searchText(item: ShopItem): string {
  let text = searchTextCache.get(item)
  if (text === undefined) {
    text = `${item.name}\n${item.typeName}`.toLowerCase()
    searchTextCache.set(item, text)
  }
  return text
}

/** Filters by search text and type, then sorts (stable; ties keep data order). */
export function queryItems<T extends ShopItem>(
  items: readonly T[],
  { search, typeKey, sort }: ItemQuery,
): T[] {
  const needle = search.trim().toLowerCase()
  const result = items.filter(
    (i) => (!typeKey || i.type === typeKey) && (!needle || searchText(i).includes(needle)),
  )
  if (sort) {
    const sign = sort.direction === 'asc' ? 1 : -1
    result.sort((a, b) => sign * (a[sort.key] - b[sort.key]))
  }
  return result
}

/** Items per shop page. */
export const SHOP_PAGE_SIZE = 30

export type Page<T> = {
  items: T[]
  /** 1-based, clamped to 1..pageCount. */
  page: number
  pageCount: number
  /** 1-based positions of the first and last item shown (0 and 0 when empty). */
  first: number
  last: number
  total: number
}

/** One page of a list. Out-of-range pages are clamped, so a shrinking result never shows blank. */
export function paginate<T>(items: readonly T[], page: number, pageSize = SHOP_PAGE_SIZE): Page<T> {
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize))
  const current = Math.min(Math.max(1, Math.trunc(page) || 1), pageCount)
  const start = (current - 1) * pageSize
  const slice = items.slice(start, start + pageSize)
  return {
    items: slice,
    page: current,
    pageCount,
    first: slice.length ? start + 1 : 0,
    last: start + slice.length,
    total: items.length,
  }
}
