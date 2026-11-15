// Release gate for third-party art in public/assets/ (see src/rules/assetPacks.ts).
// Fails while any pack in public/assets/packs.json is not "approved" (the user checks each license).
// Run before shipping a public build: `yarn check-assets`.
import { readFileSync } from 'node:fs'

const packs = JSON.parse(readFileSync(new URL('../public/assets/packs.json', import.meta.url), 'utf8'))
const temp = packs.filter((p) => p.status !== 'approved')
if (temp.length > 0) {
  console.error('Asset packs not cleared for release (status "temp"):')
  for (const p of temp) console.error(`  - ${p.key}: ${p.name} (${p.license}, ${p.source})`)
  console.error('Remove them from public/assets/ or set "status": "approved" once the license is checked.')
  process.exit(1)
}
console.log(`All ${packs.length} asset packs approved.`)
