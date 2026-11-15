import ItemIcon from './ItemIcon'
import { findService, findTier, type ActiveService } from '../rules/services'
import { serviceInfo } from '../rules/itemInfo'
import { formatMoney } from '../rules/money'
import { useItemInfo } from './itemInfo/ItemInfoContext'

type Props = {
  services: readonly ActiveService[]
  onStop: (id: string) => void
}

/** Continuous services the hero is paying for, shown in the Gear box (reuses the armor list styles). */
export default function ServiceList({ services, onStop }: Props) {
  const bindItemInfo = useItemInfo()
  if (services.length === 0) return null
  return (
    <div className="cs-armor">
      <span className="cs-armor-title">Services</span>
      <ul aria-label="Active services">
        {services.map((a) => {
          const def = findService(a.key)
          const tier = def && findTier(def, a.tier)
          if (!def || !tier) return null
          const name = def.tiers.length > 1 ? `${def.name} (${tier.label})` : def.name
          return (
            <li key={a.id} {...bindItemInfo(serviceInfo(def, tier, true))} className="has-item-info">
              <span className="cs-armor-name">
                <ItemIcon category="services" itemKey={def.key} />
                {name}
              </span>
              <span className="cs-armor-stat">{formatMoney(tier.cost)}/day</span>
              <button
                type="button"
                className="cs-remove"
                aria-label={`Stop ${name}`}
                title="Stop"
                onClick={() => onStop(a.id)}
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
