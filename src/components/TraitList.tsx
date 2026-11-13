import { useState } from 'react'
import {
  MAX_TRAIT_LEVEL,
  allTraits,
  TRAIT_POINT_COST_PER_LEVEL,
  describeTraitBonuses,
  findTrait,
  isGenericTrait,
  traitAllowedFor,
  traitKindLabel,
  type TakenTrait,
} from '../rules/traits'

type Props = {
  taken: TakenTrait[]
  /** Trait points still unspent (may be negative if the class changed after spending). */
  remainingPoints: number
  /** This character's trait level cap (default MAX_TRAIT_LEVEL; abilities may raise it). */
  maxLevel: number
  /** The character's class: background traits of other classes can't be added and give nothing. */
  className: string | undefined
  onChange: (taken: TakenTrait[]) => void
  onMaxLevelChange: (maxLevel: number) => void
}

/** Buy traits with trait points: add a trait at level 1, then raise/lower its level. */
export default function TraitList({
  taken,
  remainingPoints,
  maxLevel,
  className,
  onChange,
  onMaxLevelChange,
}: Props) {
  const [toAdd, setToAdd] = useState('')
  const canAfford = remainingPoints >= TRAIT_POINT_COST_PER_LEVEL
  const takenKeys = new Set(taken.map((x) => x.key))
  const available = allTraits().filter((t) => !takenKeys.has(t.key) && traitAllowedFor(t, className))
  const generic = available.filter(isGenericTrait)
  const background = available.filter((t) => !isGenericTrait(t))
  // The cap can't drop below the default, nor below a level a trait already has.
  const lowestAllowedMax = Math.max(MAX_TRAIT_LEVEL, ...taken.map((t) => t.level))

  const setLevel = (key: string, level: number) =>
    onChange(taken.map((t) => (t.key === key ? { ...t, level } : t)))

  const add = () => {
    if (!toAdd || !canAfford) return
    onChange([...taken, { key: toAdd, level: 1 }])
    setToAdd('')
  }

  return (
    <div className="cs-trait-list">
      <div className="cs-trait-max">
        <span id="cs-trait-max-label">Max Level:</span>
        <output aria-labelledby="cs-trait-max-label" className="cs-trait-level">
          {maxLevel}
        </output>
        <div className="cs-stepper">
          <button
            type="button"
            aria-label="Raise max trait level"
            onClick={() => onMaxLevelChange(maxLevel + 1)}
          >
            ▲
          </button>
          <button
            type="button"
            aria-label="Lower max trait level"
            title={
              maxLevel <= lowestAllowedMax
                ? `Can't go below ${MAX_TRAIT_LEVEL} or a trait's current level`
                : undefined
            }
            disabled={maxLevel <= lowestAllowedMax}
            onClick={() => onMaxLevelChange(maxLevel - 1)}
          >
            ▼
          </button>
        </div>
      </div>

      {taken.length > 0 && (
        <ul>
          {taken.map((t) => {
            const def = findTrait(t.key)
            const name = def?.name ?? t.key
            const bonuses = def ? describeTraitBonuses(def, t.level) : ''
            const blocked = def && !traitAllowedFor(def, className)
            return (
              <li key={t.key} className="cs-trait" title={def ? traitKindLabel(def) : undefined}>
                <span className="cs-trait-name">
                  {name}
                  {bonuses && <span className="cs-trait-bonus"> ({bonuses})</span>}
                  {blocked && (
                    <span className="cs-trait-blocked">
                      {' '}
                      {def.class} only: no effect for a {className}
                    </span>
                  )}
                </span>
                <span className="cs-trait-level" aria-label={`${name} level`}>
                  {t.level}
                </span>
                <div className="cs-stepper">
                  <button
                    type="button"
                    aria-label={`Raise ${name}`}
                    title={
                      t.level >= maxLevel
                        ? `Maximum level is ${maxLevel}`
                        : !canAfford
                          ? 'No trait points left'
                          : undefined
                    }
                    disabled={t.level >= maxLevel || !canAfford}
                    onClick={() => setLevel(t.key, t.level + 1)}
                  >
                    ▲
                  </button>
                  <button
                    type="button"
                    aria-label={`Lower ${name}`}
                    disabled={t.level <= 1}
                    onClick={() => setLevel(t.key, t.level - 1)}
                  >
                    ▼
                  </button>
                </div>
                <button
                  type="button"
                  className="cs-remove"
                  aria-label={`Remove ${name}`}
                  onClick={() => onChange(taken.filter((x) => x.key !== t.key))}
                >
                  ×
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {available.length > 0 && (
        <div className="cs-trait-add">
          <select
            aria-label="Trait to add"
            value={toAdd}
            onChange={(e) => setToAdd(e.target.value)}
          >
            <option value="">— Add trait —</option>
            {background.length > 0 && (
              <optgroup label={className ? `${className} background` : 'Background (class only)'}>
                {background.map((t) => (
                  <option key={t.key} value={t.key}>
                    {className ? t.name : `${t.name} (${t.class})`} — {describeTraitBonuses(t, 1)}
                  </option>
                ))}
              </optgroup>
            )}
            {generic.length > 0 && (
              <optgroup label="Generic">
                {generic.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.name} — {describeTraitBonuses(t, 1)}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <button
            type="button"
            className="cs-add"
            disabled={!toAdd || !canAfford}
            title={!canAfford ? 'No trait points left' : undefined}
            onClick={add}
          >
            + Add
          </button>
        </div>
      )}
    </div>
  )
}
