import ItemIcon from './ItemIcon'
import type { ClassDefinition } from '../rules/classes'
import { weaponInfo } from '../rules/itemInfo'
import { findWeapon } from '../rules/weapons'
import { useItemInfo } from './itemInfo/ItemInfoContext'

/**
 * A small marker on weapons-tray rows bought from the shop: the weapon's icon (ⓘ if it has none). Hover / right-click it for the
 * item info window. (The marker is used instead of the row so the text boxes keep their
 * normal right-click menu.) Renders nothing for hand-written rows.
 */
export default function WeaponInfoMark({
  itemKey,
  heroClass,
}: {
  itemKey: string | undefined
  heroClass: ClassDefinition | undefined
}) {
  const bindItemInfo = useItemInfo()
  const weapon = itemKey ? findWeapon(itemKey) : undefined
  if (!weapon) return null
  const bindings = bindItemInfo(weaponInfo(weapon, heroClass))
  return (
    <span
      {...bindings}
      className={`${bindings.className} cs-info-mark`}
      aria-label={`${weapon.name} details`}
      role="button"
    >
      <ItemIcon category="weapons" itemKey={weapon.key} fallback="ⓘ" />
    </span>
  )
}
