/**
 * Merges every JSON file of a data folder into one list.
 *
 * `modules` maps file path → parsed JSON (the JSON item source builds it from `import.meta.glob`;
 * see src/data/itemSource.ts). Any .json file dropped into a folder is picked up at build time,
 * e.g. items/weapon/special_weapon.json joins the shop's weapons.
 *
 * - Each file must hold a JSON array of entries with a string `key`.
 * - Files are read in path order, so the result is stable.
 * - A key used twice (in the same or different files) is an error, naming both files.
 */
export function mergeDataFiles<T extends { key: string }>(
  modules: Record<string, unknown>,
  label: string,
): T[] {
  const seen = new Map<string, string>()
  const result: T[] = []
  for (const path of Object.keys(modules).sort()) {
    const file = path.replace(/^(\.\.\/)+/, '')
    const data = modules[path]
    if (!Array.isArray(data)) throw new Error(`${label}: ${file} must contain a JSON array`)
    for (const entry of data as T[]) {
      if (typeof entry?.key !== 'string') {
        throw new Error(`${label}: an entry in ${file} has no "key"`)
      }
      const previous = seen.get(entry.key)
      if (previous) {
        throw new Error(`${label}: key "${entry.key}" is in both ${previous} and ${file}`)
      }
      seen.set(entry.key, file)
      result.push(entry)
    }
  }
  return result
}

/** Key → entry, for O(1) lookups in long item lists (instead of Array.find per lookup). */
export function indexByKey<T extends { key: string }>(items: readonly T[]): ReadonlyMap<string, T> {
  return new Map(items.map((i) => [i.key, i]))
}
