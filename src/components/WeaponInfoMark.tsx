import ItemIcon from './ItemIcon'
import type { ClassDefinition } from '../rules/classes'
import { formatModifier } from '../rules/abilityModifiers'
import { weaponInfo, type ItemInfo } from '../rules/itemInfo'
import type { WeaponMagic } from '../rules/magicItems'
import { findWeapon } from '../rules/weapons'
import { useItemInfo } from './itemInfo/ItemInfoContext'

/**
 * A small marker on weapons-tray rows bought from the shop or found as treasure: the weapon's icon (ⓘ if it has
 * none). Hover / right-click it for the item info window (with a magic weapon's bonus and powers). (The marker is
 * used instead of the row so the text boxes keep their normal right-click menu.) Renders nothing for hand-written rows.
 */
export default function WeaponInfoMark({
  itemKey,
  heroClass,
  name,
  magic,
}: {
  itemKey: string | undefined
  heroClass: ClassDefinition | undefined
  /** The row's name (a magic weapon's, e.g. "sword +1"). */
  name?: string
  magic?: WeaponMagic
}) {
  const bindItemInfo = useItemInfo()
  const weapon = itemKey ? findWeapon(itemKey) : undefined
  if (!weapon) return null
  const base = weaponInfo(weapon, heroClass)
  const info: ItemInfo = magic
    ? {
        ...base,
        title: name || base.title,
        subtitle: `Magic ${base.subtitle.toLowerCase()}`,
        lines: [...base.lines, { label: 'Magic', value: `${formatModifier(magic.atk)} attack, ${formatModifier(magic.dmg)} damage` }],
        notes: [...base.notes, ...(magic.note ? [{ text: magic.note, warn: magic.atk < 0 }] : [])],
      }
    : base
  const bindings = bindItemInfo(info)
  return (
    <span
      {...bindings}
      className={`${bindings.className} cs-info-mark`}
      aria-label={`${name || weapon.name} details`}
      role="button"
    >
      <ItemIcon category="weapons" itemKey={weapon.key} fallback="ⓘ" />
    </span>
  )
}
