import ItemIcon from './ItemIcon'
import { findPotion, type OwnedPotion } from '../rules/potions'
import { potionInfo } from '../rules/itemInfo'
import { useItemInfo } from './itemInfo/ItemInfoContext'

type Props = {
  potions: readonly OwnedPotion[]
  onDrink: (id: string) => void
  onDrop: (id: string) => void
  /** Result of the last drink (roll log), or an error. */
  lastResult: string | null
}

/** Potions the hero carries, shown in the Gear box (reuses the armor list styles). */
export default function PotionList({ potions, onDrink, onDrop, lastResult }: Props) {
  const bindItemInfo = useItemInfo()
  if (potions.length === 0 && !lastResult) return null
  return (
    <div className="cs-armor">
      <span className="cs-armor-title">Potions</span>
      {potions.length > 0 && (
        <ul aria-label="Potions">
          {potions.map((o) => {
            const p = findPotion(o.key)
            if (!p) return null
            return (
              <li key={o.id} {...bindItemInfo(potionInfo(p, true))} className="has-item-info">
                <span className="cs-armor-name">
                  <ItemIcon category="potions" itemKey={p.key} />
                  {p.name}
                </span>
                <span className="cs-armor-stat">{p.weight} lb</span>
                <button type="button" className="cs-armor-action" onClick={() => onDrink(o.id)}>
                  Drink
                </button>
                <button
                  type="button"
                  className="cs-remove"
                  aria-label={`Drop ${p.name}`}
                  title="Drop"
                  onClick={() => onDrop(o.id)}
                >
                  ×
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {lastResult && (
        <p className="cs-roll-log" role="status">
          {lastResult}
        </p>
      )}
    </div>
  )
}
