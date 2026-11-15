import ItemIcon from './ItemIcon'
import { findGear, type OwnedGear } from '../rules/gear'
import { gearInfo } from '../rules/itemInfo'
import { useItemInfo } from './itemInfo/ItemInfoContext'

type Props = {
  owned: readonly OwnedGear[]
  onDrop: (id: string) => void
}

/** Gear bought in the shop, shown in the Gear box (reuses the armor list styles). */
export default function OwnedGearList({ owned, onDrop }: Props) {
  const bindItemInfo = useItemInfo()
  if (owned.length === 0) return null
  return (
    <div className="cs-armor">
      <span className="cs-armor-title">Items</span>
      <ul aria-label="Owned gear">
        {owned.map((o) => {
          const g = findGear(o.key)
          if (!g) return null
          return (
            <li key={o.id} {...bindItemInfo(gearInfo(g, true))} className="has-item-info">
              <span className="cs-armor-name">
                <ItemIcon category="gear" itemKey={g.key} />
                {g.name}
              </span>
              <span className="cs-armor-stat">
                {g.weight} lb{g.capacityBonus ? ` · +${g.capacityBonus} lb capacity` : ''}
                {g.speed !== null ? ` · ${g.speed}% speed` : ''}
                {g.bonusSpeed ? ` · +${g.bonusSpeed}% bonus speed` : ''}
              </span>
              <button
                type="button"
                className="cs-remove"
                aria-label={`Drop ${g.name}`}
                title="Drop"
                onClick={() => onDrop(o.id)}
              >
                ×
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
