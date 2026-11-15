import ItemIcon from './ItemIcon'
import { describeSpecialist, findSpecialist, type HiredSpecialist } from '../rules/specialists'
import { specialistInfo } from '../rules/itemInfo'
import { formatMoney } from '../rules/money'
import { useItemInfo } from './itemInfo/ItemInfoContext'

type Props = {
  hired: readonly HiredSpecialist[]
  onDismiss: (id: string) => void
}

/** Specialists the hero employs, shown in the Gear box (reuses the armor list styles). */
export default function HirelingList({ hired, onDismiss }: Props) {
  const bindItemInfo = useItemInfo()
  if (hired.length === 0) return null
  return (
    <div className="cs-armor">
      <span className="cs-armor-title">Hirelings</span>
      <ul aria-label="Hired specialists">
        {hired.map((h) => {
          const def = findSpecialist(h.key)
          if (!def) return null
          return (
            <li key={h.id} {...bindItemInfo(specialistInfo(def, true))} className="has-item-info">
              <span className="cs-armor-name">
                <ItemIcon category="specialists" itemKey={def.key} />
                {def.name}
              </span>
              <span className="cs-armor-stat">
                {describeSpecialist(def) || '—'} · {formatMoney(def.cost_per_day)}/day
              </span>
              <button
                type="button"
                className="cs-remove"
                aria-label={`Dismiss ${def.name}`}
                title="Dismiss"
                onClick={() => onDismiss(h.id)}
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
