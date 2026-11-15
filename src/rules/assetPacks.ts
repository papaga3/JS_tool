/**
 * Third-party art packs in `public/assets/<key>/`, listed in `public/assets/packs.json`.
 * A pack is `temp` until the user has checked its license: usable while developing, never shipped.
 * The user flips it to `approved` by hand. `yarn check-assets` (scripts/check-assets.mjs) refuses a
 * release while any pack is still temp.
 */
export type AssetPackStatus = 'temp' | 'approved'

export type AssetPack = {
  key: string
  name: string
  author: string
  source: string
  license: string
  licenseUrl: string
  status: AssetPackStatus
}

const STATUSES: readonly string[] = ['temp', 'approved']

/** Problems with the manifest against the pack folders that exist (empty = consistent). */
export function assetPackProblems(packs: readonly AssetPack[], folders: readonly string[]): string[] {
  const problems: string[] = []
  const keys = new Set<string>()
  for (const p of packs) {
    if (keys.has(p.key)) problems.push(`duplicate pack key "${p.key}"`)
    keys.add(p.key)
    if (!STATUSES.includes(p.status)) problems.push(`pack "${p.key}": unknown status "${p.status}"`)
    for (const field of ['name', 'author', 'source', 'license', 'licenseUrl'] as const) {
      if (!p[field]) problems.push(`pack "${p.key}": missing ${field}`)
    }
    if (!folders.includes(p.key)) problems.push(`pack "${p.key}": no folder (or no license file) in public/assets/`)
  }
  for (const f of folders) if (!keys.has(f)) problems.push(`folder public/assets/${f}/ is not listed in packs.json`)
  return problems
}

/** Packs that may not ship yet. */
export function tempPacks(packs: readonly AssetPack[]): AssetPack[] {
  return packs.filter((p) => p.status !== 'approved')
}
