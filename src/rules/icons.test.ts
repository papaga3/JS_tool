import { describe, expect, it } from 'vitest'
import { itemIconUrl, SCROLL_ICON_KEY, type IconCategory } from './icons'
import { allMonsters } from './monsters'
import { foeMonster } from './urbanFight'
import { urbanFightData } from '../data/urbanData'

// The icon files on disk (paths only; nothing is loaded).
const FILES = new Set(
  Object.keys(import.meta.glob('../../public/icons/**/*.svg')).map((p) => p.replace(/^.*public\/icons\//, '')),
)
const exists = (category: IconCategory, key: string) => FILES.has(`${category}/${key}.svg`)

describe('item icons', () => {
  it('builds the served URL', () => {
    expect(itemIconUrl('potions', 'healing', '/')).toBe('/icons/potions/healing.svg')
    expect(itemIconUrl('gear', 'map', '/app')).toBe('/app/icons/gear/map.svg')
  })

  it('scrolls share one icon', () => {
    expect(exists('scrolls', SCROLL_ICON_KEY)).toBe(true)
  })
})

describe('monster icons', () => {
  // Icons are optional (a missing file just shows no icon), but an icon a monster or foe names must exist.
  it("a monster's named icon file exists", () => {
    expect(allMonsters().filter((m) => m.icon && !exists('monsters', m.icon)).map((m) => m.key)).toEqual([])
  })

  it("an urban foe's named icon file exists", () => {
    const foes = [...urbanFightData().foes.values()]
    expect(foes.filter((f) => f.icon && !exists('monsters', f.icon)).map((f) => f.key)).toEqual([])
    expect(foeMonster(urbanFightData().foes.get('vermin')!, 1).icon).toBe('rat')
  })
})
