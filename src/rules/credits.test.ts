import { describe, expect, it } from 'vitest'
import { creditsByAuthor, parseCreditsTable } from './credits'

const MD = `# Weapon icons: credits

Some text | with a pipe.

| File | Original icon | Author | Source |
| --- | --- | --- | --- |
| \`sword.svg\` | broadsword | Lorc | https://game-icons.net/1x1/lorc/broadsword.html |
| \`mace.svg\` | flanged-mace | Delapouite | https://game-icons.net/1x1/delapouite/flanged-mace.html |
| \`axe.svg\` | war-axe | Lorc | https://game-icons.net/1x1/lorc/war-axe.html |
`

describe('icon credits', () => {
  it('reads the icon rows of a CREDITS.md table, skipping the header', () => {
    expect(parseCreditsTable(MD)).toEqual([
      { file: 'sword.svg', icon: 'broadsword', author: 'Lorc', url: 'https://game-icons.net/1x1/lorc/broadsword.html' },
      { file: 'mace.svg', icon: 'flanged-mace', author: 'Delapouite', url: 'https://game-icons.net/1x1/delapouite/flanged-mace.html' },
      { file: 'axe.svg', icon: 'war-axe', author: 'Lorc', url: 'https://game-icons.net/1x1/lorc/war-axe.html' },
    ])
  })

  it('counts icons per author, most first', () => {
    expect(creditsByAuthor(parseCreditsTable(MD))).toEqual([
      { author: 'Lorc', count: 2 },
      { author: 'Delapouite', count: 1 },
    ])
  })

  it('every CREDITS.md in public/icons parses, one row per icon file', () => {
    const credits = import.meta.glob('../../public/icons/*/CREDITS.md', { query: '?raw', import: 'default', eager: true })
    const files = Object.keys(import.meta.glob('../../public/icons/*/*.svg'))
    expect(Object.keys(credits).length).toBeGreaterThanOrEqual(9)
    for (const [path, md] of Object.entries(credits)) {
      const folder = path.replace(/^.*public\/icons\//, '').replace(/\/CREDITS\.md$/, '')
      const svgs = files.filter((f) => f.includes(`/icons/${folder}/`)).map((f) => f.replace(/^.*\//, '')).sort()
      expect(parseCreditsTable(md as string).map((c) => c.file).sort(), folder).toEqual(svgs)
    }
  })
})
