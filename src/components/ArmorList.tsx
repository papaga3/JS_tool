import ItemIcon from './ItemIcon'
import type { OwnedArmor } from '../character/character'
import { armorSlot, findArmor, type ResolvedArmor } from '../rules/armor'
import { formatModifier } from '../rules/abilityModifiers'
import type { ClassDefinition } from '../rules/classes'
import { armorInfo } from '../rules/itemInfo'
import { useItemInfo } from './itemInfo/ItemInfoContext'

type Props = {
  armors: OwnedArmor[]
  /** Why the hero's class can't wear this piece, or null if it can. */
  restrictionFor: (armor: OwnedArmor) => string | null
  onEquip: (id: string, equipped: boolean) => void
  onRemove: (id: string) => void
  heroClass: ClassDefinition | undefined
}

/** Owned stats (as bought) plus shop-only fields like cost, for the info window. */
const toResolved = (a: OwnedArmor): ResolvedArmor => ({
  cost: findArmor(a.key)?.cost ?? 0,
  ...a,
})

const statText = (a: OwnedArmor) =>
  armorSlot(a) === 'body'
    ? `AC ${a.AC}${a.bonus_AC ? ` ${formatModifier(a.bonus_AC)}` : ''}`
    : `${formatModifier(a.bonus_AC)} AC`

/**
 * Owned armor in two sections: Worn (counts toward AC) and Inventory (carried, not worn).
 * One body armor and one shield can be worn at a time; armor the class can't use stays in inventory.
 */
export default function ArmorList({
  armors,
  restrictionFor,
  onEquip,
  onRemove,
  heroClass,
}: Props) {
  const bindItemInfo = useItemInfo()
  const worn = armors.filter((a) => a.equipped)
  const carried = armors.filter((a) => !a.equipped)

  const row = (a: OwnedArmor) => {
    const restriction = a.equipped ? null : restrictionFor(a)
    const info = armorInfo(toResolved(a), heroClass, a.equipped)
    // Magic armor found as treasure: its bonus is already in the numbers; show what it is.
    if (a.magic?.note) info.notes = [...info.notes, { text: a.magic.note, warn: a.magic.bonus <= 0 }]
    return (
      <li
        key={a.id}
        {...bindItemInfo(info)}
        className={restriction ? 'has-item-info cs-armor-restricted' : 'has-item-info'}
      >
        <span className="cs-armor-name">
          <ItemIcon category="armors" itemKey={a.key} />
          {a.name}
        </span>
        <span className="cs-armor-stat">
          {statText(a)} · {a.weight} lb
        </span>
        {a.equipped ? (
          <button type="button" className="cs-armor-action" onClick={() => onEquip(a.id, false)}>
            Take off
          </button>
        ) : restriction ? (
          <span className="cs-armor-cant" title={restriction}>
            Can't use
          </span>
        ) : (
          <button type="button" className="cs-armor-action" onClick={() => onEquip(a.id, true)}>
            Wear
          </button>
        )}
        <button
          type="button"
          className="cs-remove"
          aria-label={`Remove ${a.name}`}
          onClick={() => onRemove(a.id)}
        >
          ×
        </button>
      </li>
    )
  }

  return (
    <div className="cs-armor">
      <span className="cs-armor-title">Worn</span>
      {worn.length === 0 ? (
        <p className="cs-armor-empty">Nothing worn.</p>
      ) : (
        <ul aria-label="Worn armor">{worn.map(row)}</ul>
      )}

      <span className="cs-armor-title">Inventory</span>
      {carried.length === 0 ? (
        <p className="cs-armor-empty">
          {armors.length === 0 ? 'Empty. Buy armor in the Shop.' : 'Empty.'}
        </p>
      ) : (
        <ul aria-label="Armor in inventory">{carried.map(row)}</ul>
      )}
    </div>
  )
}
