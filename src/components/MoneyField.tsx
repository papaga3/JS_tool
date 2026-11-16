import { useState } from 'react'
import {
  DISPLAY_CURRENCIES,
  INPUT_CURRENCIES,
  applyMoneyChange,
  parseCoinCount,
  splitCopper,
  toCopper,
  type MoneyOperation,
} from '../rules/money'

type Props = {
  /** Total money in copper pieces. */
  moneyCp: number
  onChange: (moneyCp: number) => void
  /** Infinite wealth (the Endless treasure): shown as ∞; costs are not charged. */
  endless?: boolean
}

const emptyAmounts = () => Object.fromEntries(INPUT_CURRENCIES.map((c) => [c.key, '']))

/**
 * Shows the purse as gp / sp / cp (each directly editable, normalised on commit),
 * with + / − buttons that ask for a gp/sp/cp combination to add or remove.
 */
export default function MoneyField({ moneyCp, onChange, endless = false }: Props) {
  const shown = splitCopper(moneyCp)

  // Direct edit of one coin box: hold the typed text as a draft, commit on blur/Enter.
  const [draft, setDraft] = useState<{ key: string; value: string } | null>(null)
  const commitDraft = () => {
    if (!draft) return
    const n = parseCoinCount(draft.value)
    // Invalid entries revert; valid ones replace that coin's count and re-normalise the total.
    if (n !== null) onChange(toCopper({ ...shown, [draft.key]: n }))
    setDraft(null)
  }

  // Add/remove prompt.
  const [op, setOp] = useState<MoneyOperation | null>(null)
  const [amounts, setAmounts] = useState<Record<string, string>>(emptyAmounts)
  const [error, setError] = useState('')

  const openPrompt = (next: MoneyOperation) => {
    setOp(next)
    setAmounts(emptyAmounts())
    setError('')
  }
  const closePrompt = () => {
    setOp(null)
    setError('')
  }
  const confirm = () => {
    if (!op) return
    const result = applyMoneyChange(moneyCp, op, amounts)
    if (!result.ok) {
      setError(result.error)
      return
    }
    onChange(result.moneyCp)
    closePrompt()
  }

  return (
    <>
      <div className="cs-money">
        <span className="cs-money-label" id="cs-money-label">
          Money:
        </span>
        {endless && (
          <span className="cs-money-endless" title="Infinite wealth (the Endless treasure): nothing costs you money">
            ∞
          </span>
        )}
        <div className="cs-coins" role="group" aria-labelledby="cs-money-label">
          {DISPLAY_CURRENCIES.map((c) => (
            <label key={c.key} className="cs-coin" title={c.name}>
              <input
                type="text"
                inputMode="numeric"
                aria-label={c.name}
                value={draft?.key === c.key ? draft.value : String(shown[c.key])}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setDraft({ key: c.key, value: e.target.value })}
                onBlur={commitDraft}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    e.currentTarget.blur()
                  } else if (e.key === 'Escape') {
                    setDraft(null)
                  }
                }}
              />
              <span>{c.key}</span>
            </label>
          ))}
        </div>
        <div className="cs-stepper">
          <button
            type="button"
            aria-label="Add money"
            aria-pressed={op === 'add'}
            onClick={() => openPrompt('add')}
          >
            +
          </button>
          <button
            type="button"
            aria-label="Remove money"
            aria-pressed={op === 'remove'}
            onClick={() => openPrompt('remove')}
          >
            −
          </button>
        </div>
      </div>

      {op && (
        <div
          className="cs-money-prompt"
          role="group"
          aria-label={op === 'add' ? 'Money to add' : 'Money to remove'}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              confirm()
            } else if (e.key === 'Escape') {
              closePrompt()
            }
          }}
        >
          <span className="cs-money-prompt-title">{op === 'add' ? 'Add:' : 'Remove:'}</span>
          {INPUT_CURRENCIES.map((c, i) => (
            <label key={c.key} className="cs-coin" title={c.name}>
              <input
                type="text"
                inputMode="numeric"
                placeholder="0"
                aria-label={`${c.name} to ${op}`}
                aria-invalid={error !== ''}
                autoFocus={i === 0}
                value={amounts[c.key]}
                onChange={(e) => {
                  setAmounts((a) => ({ ...a, [c.key]: e.target.value }))
                  setError('')
                }}
              />
              <span>{c.key}</span>
            </label>
          ))}
          <div className="cs-money-actions">
            <button type="button" className="cs-add" onClick={confirm}>
              {op === 'add' ? 'Add' : 'Remove'}
            </button>
            <button type="button" className="cs-add" onClick={closePrompt}>
              Cancel
            </button>
          </div>
          {error && (
            <p className="cs-money-error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </>
  )
}
