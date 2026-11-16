import ItemIcon from './ItemIcon'
import { SCROLL_ICON_KEY } from '../rules/icons'
import { useState } from 'react'
import type { ClassDefinition } from '../rules/classes'
import { scrollInfo } from '../rules/itemInfo'
import { formatMoney } from '../rules/money'
import {
  learnScrollProblem,
  LEARN_SPELL_COST_CP,
  scrollName,
  scrollSpell,
  scrollSpells,
  SCROLL_WEIGHT_LB,
  type OwnedScroll,
} from '../rules/scrolls'
import { useItemInfo } from './itemInfo/ItemInfoContext'

type Props = {
  scrolls: readonly OwnedScroll[]
  cls: ClassDefinition | undefined
  level: number
  spellbook: readonly string[]
  moneyCp: number
  onLearn: (id: string) => void
  onDrop: (id: string) => void
  /** Adds a scroll by hand (treasure adds found scrolls itself; this is for rewards the DM decides). */
  onFound: (spellKey: string) => void
}

/** Spell scrolls carried, in the Gear box (reuses the armor list styles). */
export default function ScrollList({ scrolls, cls, level, spellbook, moneyCp, onLearn, onDrop, onFound }: Props) {
  const bindItemInfo = useItemInfo()
  const [found, setFound] = useState('')
  const [adding, setAdding] = useState(false)
  const hero = { cls, level, spellbook, moneyCp }
  return (
    <div className="cs-armor">
      <span className="cs-armor-title">Scrolls</span>
      {scrolls.length > 0 && (
        <ul aria-label="Scrolls">
          {scrolls.map((o) => {
            const spell = scrollSpell(o.key)
            if (!spell) return null
            const problem = learnScrollProblem(spell, hero)
            return (
              <li key={o.id} {...bindItemInfo(scrollInfo(spell, cls, problem))} className="has-item-info">
                <span className="cs-armor-name">
                  <ItemIcon category="scrolls" itemKey={SCROLL_ICON_KEY} />
                  {scrollName(spell)}
                </span>
                <span className="cs-armor-stat">{SCROLL_WEIGHT_LB} lb</span>
                <button
                  type="button"
                  className="cs-armor-action"
                  disabled={problem !== null}
                  title={problem ?? `Copy it into your spellbook for ${formatMoney(LEARN_SPELL_COST_CP)}; the scroll is destroyed`}
                  onClick={() => onLearn(o.id)}
                >
                  Learn ({formatMoney(LEARN_SPELL_COST_CP)})
                </button>
                <button
                  type="button"
                  className="cs-remove"
                  aria-label={`Drop ${scrollName(spell)}`}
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
      {adding ? (
        <div className="cs-trait-add">
          <select aria-label="Scroll found" value={found} onChange={(e) => setFound(e.target.value)}>
            <option value="">— Scroll found —</option>
            {scrollSpells().map((s) => (
              <option key={s.key} value={s.key}>
                {scrollName(s)}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="cs-add"
            disabled={!found}
            onClick={() => {
              onFound(found)
              setFound('')
              setAdding(false)
            }}
          >
            Add
          </button>
          <button type="button" className="cs-add" onClick={() => setAdding(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="cs-add"
          title="Scrolls are rewards from quests and dungeons. Until the app hands them out, add the ones you find here."
          onClick={() => setAdding(true)}
        >
          + Found a scroll
        </button>
      )}
    </div>
  )
}
