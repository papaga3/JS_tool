import type { OwnedMagicItem } from '../rules/magicItems'
import { magicItemInfo, valuableInfo } from '../rules/itemInfo'
import { formatMoney } from '../rules/money'
import { valuableSalePrice, valuablesValueCp, type OwnedValuable } from '../rules/valuables'
import { useItemInfo } from './itemInfo/ItemInfoContext'

type Props = {
  valuables: readonly OwnedValuable[]
  magicItems: readonly OwnedMagicItem[]
  /** The hero's Charisma score (what valuables sell for). */
  cha: number | null
  onDropValuable: (id: string) => void
  onDropMagicItem: (id: string) => void
  /** Spends one charge of a wand or staff. */
  onUseCharge: (id: string) => void
}

/**
 * Found treasure in the Treasure box (DESIGN_NOTES "Treasure"): valuables (sold at a shop for 25–60 % of their
 * worth by Charisma) and magic items other than weapons, armor, potions and Magic-User scrolls (those join their
 * own lists). Hover an entry for its details. Reuses the armor list styles.
 */
export default function TreasureList({ valuables, magicItems, cha, onDropValuable, onDropMagicItem, onUseCharge }: Props) {
  const bindItemInfo = useItemInfo()
  if (!valuables.length && !magicItems.length) return null
  return (
    <>
      {valuables.length > 0 && (
        <div className="cs-armor">
          <span className="cs-armor-title">Valuables (worth {formatMoney(valuablesValueCp(valuables))})</span>
          <ul aria-label="Valuables">
            {valuables.map((v) => (
              <li key={v.id} {...bindItemInfo(valuableInfo(v, valuableSalePrice(v.valueCp, cha)))} className="has-item-info">
                <span className="cs-armor-name">{v.name}</span>
                <span className="cs-armor-stat">{formatMoney(v.valueCp)}</span>
                <button type="button" className="cs-remove" aria-label={`Drop ${v.name}`} title="Drop" onClick={() => onDropValuable(v.id)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {magicItems.length > 0 && (
        <div className="cs-armor">
          <span className="cs-armor-title">Magic items</span>
          <ul aria-label="Magic items">
            {magicItems.map((m) => (
              <li key={m.id} {...bindItemInfo(magicItemInfo(m))} className="has-item-info">
                <span className="cs-armor-name">{m.name}</span>
                {m.charges !== null && <span className="cs-armor-stat">{m.charges} charges</span>}
                {m.charges !== null && (
                  <button type="button" className="cs-armor-action" disabled={m.charges <= 0} onClick={() => onUseCharge(m.id)}>
                    Use
                  </button>
                )}
                <button type="button" className="cs-remove" aria-label={`Drop ${m.name}`} title="Drop" onClick={() => onDropMagicItem(m.id)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}
