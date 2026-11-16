import { isEmptyWeapon, type Character, type Weapon } from '../character/character'
import { formatModifier } from './abilityModifiers'
import { addDamageBonus } from './damage'
import type { WeaponMagic } from './magicItems'
import type { Loot } from './treasure'
import { findWeapon, weaponAttackBonus } from './weapons'

/**
 * Puts rolled loot (treasure.ts) on the character: coins in the purse, valuables and magic items in their lists,
 * potions and Magic-User scrolls with the others, a magic weapon in the first empty weapons-tray row (or a new
 * row), magic armor carried but not worn. The Endless treasure turns on infinite wealth. Pure: `newId` makes ids.
 */
export function applyLoot(c: Character, loot: Loot, newId: () => string = () => crypto.randomUUID()): Character {
  let weapons = c.weapons
  const armors = [...c.armors]
  const potions = [...c.potions]
  const scrolls = [...c.scrolls]
  const magicItems = [...c.magicItems]
  for (const m of loot.magic) {
    if (m.kind === 'potion') potions.push({ id: newId(), key: m.key })
    else if (m.kind === 'scroll') scrolls.push({ id: newId(), key: m.key })
    else if (m.kind === 'armor') armors.push({ ...m.armor, id: newId(), equipped: false })
    else if (m.kind === 'item') magicItems.push({ ...m.item, id: newId() })
    else {
      const row = magicWeaponRow(m.itemKey, m.name, m.weight, m.magic)
      const empty = weapons.findIndex(isEmptyWeapon)
      weapons = empty === -1 ? [...weapons, row] : weapons.map((w, i) => (i === empty ? row : w))
    }
  }
  return {
    ...c,
    moneyCp: c.moneyCp + loot.coinsCp,
    endlessWealth: c.endlessWealth || loot.endless,
    valuables: [...c.valuables, ...loot.valuables.map((v) => ({ ...v, id: newId() }))],
    weapons,
    armors,
    potions,
    scrolls,
    magicItems,
  }
}

/** A weapons-tray row for a magic weapon: the shop weapon's numbers plus its magic. */
export function magicWeaponRow(itemKey: string, name: string, weight: number, magic: WeaponMagic): Weapon {
  const w = findWeapon(itemKey)
  return {
    name,
    atk: formatModifier((w ? weaponAttackBonus(w) : 0) + magic.atk) || '+0',
    dmg: w ? addDamageBonus(w.damage, w.enchantment + magic.dmg) : '',
    weight: String(weight),
    itemKey,
    magic,
  }
}
