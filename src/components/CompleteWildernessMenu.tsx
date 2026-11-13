import { useEffect, useRef, useState } from 'react'
import type { City, CityInput } from '../rules/city'
import { ADVENTURE_XP_REWARD, type Destination } from '../rules/adventure'
import CityFields from './CityFields'
import './CharacterCreator.css'

type Props = {
  open: boolean
  onClose: () => void
  /** Every known city. */
  cities: City[]
  /** The hero's current city, if any. */
  current: City | null
  /** True when the heat drove the hero out of the current city. */
  mustLeave: boolean
  onComplete: (destination: Destination) => void
}

type Choice = 'stay' | 'known' | 'new'

/**
 * Completing a wilderness adventure: where did the journey end? Back where the hero was, in another
 * known city, or in a new city (name and base heat). Arriving elsewhere lifts "must leave".
 */
export default function CompleteWildernessMenu({ open, onClose, cities, current, mustLeave, onComplete }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const others = cities.filter((c) => c.id !== current?.id)
  const [choice, setChoice] = useState<Choice>('stay')
  const [knownId, setKnownId] = useState('')
  const [next, setNext] = useState<CityInput>({ name: '', heat: 0 })

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      // Forced out (or no city yet): arriving somewhere is the likely answer.
      setChoice(!current || mustLeave ? 'new' : 'stay')
      setKnownId('')
      setNext({ name: '', heat: 0 })
      dialog.showModal()
    }
    if (!open && dialog.open) dialog.close()
  }, [open, current, mustLeave])

  const knownCity = others.find((c) => c.id === knownId)
  const canComplete = choice === 'stay' || (choice === 'known' ? !!knownCity : !!next.name.trim())
  const destination = (): Destination =>
    choice === 'known' ? { kind: 'known', cityId: knownId } : choice === 'new' ? { kind: 'new', city: next } : { kind: 'stay' }

  const option = (value: Choice, title: string, text: string, disabled = false) => (
    <label
      className={`creator-class${choice === value ? ' creator-class-selected' : ''}${disabled ? ' creator-class-disabled' : ''}`}
    >
      <input type="radio" name="wild-end" checked={choice === value} disabled={disabled} onChange={() => setChoice(value)} />
      <strong>{title}</strong>
      <span>{text}</span>
    </label>
  )

  return (
    <dialog
      ref={dialogRef}
      className="shop creator"
      aria-labelledby="wild-complete-title"
      onClose={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <header className="shop-header">
        <h2 id="wild-complete-title">Wilderness Adventure Complete</h2>
        <span className="shop-purse" />
        <button type="button" className="shop-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </header>
      <div className="shop-panel">
        <fieldset className="creator-classes">
          <legend>Where did the journey end?</legend>
          {option(
            'stay',
            current ? `Back in ${current.name}` : 'No city',
            current
              ? mustLeave
                ? `You still can't take urban adventures there (heat ${current.heat}).`
                : `Heat ${current.heat}.`
              : 'You have no city yet.',
          )}
          {option(
            'known',
            'In a city you know',
            others.length ? 'Its heat is as you left it (minus what has cooled since).' : 'You know no other city yet.',
            others.length === 0,
          )}
          {choice === 'known' && (
            <label className="adventure-city">
              <span>City</span>
              <select value={knownId} onChange={(e) => setKnownId(e.target.value)}>
                <option value="">Choose…</option>
                {others.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} (heat {c.heat})
                  </option>
                ))}
              </select>
            </label>
          )}
          {option('new', 'In a new city', 'Urban adventures happen there from now on, starting at its base heat.')}
        </fieldset>
        {choice === 'new' && <CityFields value={next} onChange={setNext} placeholder="The city you reached" />}
      </div>
      <footer className="creator-footer">
        <button
          type="button"
          className="creator-primary"
          disabled={!canComplete}
          title={canComplete ? undefined : choice === 'known' ? 'Choose the city' : 'Name the city first'}
          onClick={() => onComplete(destination())}
        >
          Complete (+{ADVENTURE_XP_REWARD} XP)
        </button>
      </footer>
    </dialog>
  )
}
