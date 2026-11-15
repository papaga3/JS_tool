import { useEffect, useRef, useState } from 'react'
import {
  ADVENTURE_TYPE_INFO,
  ADVENTURE_TYPES,
  createAdventure,
  currentCity,
  newAdventureOptions,
  startProblem,
  type Adventure,
  type AdventureState,
  type AdventureType,
  type ThreatChoice,
} from '../rules/adventure'
import { formatModifier } from '../rules/abilityModifiers'
import type { ThreatOptions } from '../rules/threat'
import type { CityInput } from '../rules/city'
import CityFields from './CityFields'
import { drawPlot } from '../rules/plots'
import { urbanData } from '../data/urbanData'
import './CharacterCreator.css'

type Props = {
  open: boolean
  onClose: () => void
  heroLevel: number
  /** For the start checks (urban needs a city that hasn't thrown the hero out). */
  state: AdventureState
  /** `firstCity` is set when a first urban adventure names the city (and its base heat). */
  onStart: (adventure: Adventure, firstCity?: CityInput) => void
  /** Extra reasons from the world map why a type can't start now (e.g. urban: not in the current city). */
  mapProblem?: (type: AdventureType) => string | null
}

/**
 * The "New adventure" menu: pick the type (urban, dungeon, wilderness) and the threat level — the
 * hero's level, or level + (1d4 − 1d4), minimum 1. The random option is rolled once per opening.
 * Urban adventures happen in the hero's city: the first one asks for its name and base heat; the option is
 * disabled while the heat forces the hero to leave.
 */
export default function NewAdventureMenu({ open, onClose, heroLevel, state, onStart, mapProblem }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [type, setType] = useState<AdventureType | null>(null)
  const [choice, setChoice] = useState<ThreatChoice>('level')
  const [options, setOptions] = useState<ThreatOptions | null>(null)
  const [city, setCity] = useState<CityInput>({ name: '', heat: 0 })

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      setType(null)
      setChoice('level')
      setOptions(newAdventureOptions(heroLevel))
      setCity({ name: '', heat: 0 })
      dialog.showModal()
    }
    if (!open && dialog.open) dialog.close()
  }, [open, heroLevel])

  const here = currentCity(state)
  const needsCityName = type === 'urban' && !here
  const canStart = !!type && !startProblem(state, type) && !mapProblem?.(type) && (!needsCityName || !!city.name.trim())
  const start = () => {
    if (!type || !options || !canStart) return
    const adventure = createAdventure(type, options, choice, heroLevel)
    // Urban adventures draw their plot once, at random, when they start (user rule).
    const withPlot = type === 'urban' ? { ...adventure, plot: drawPlot(urbanData()) } : adventure
    onStart(withPlot, needsCityName ? city : undefined)
  }

  const r = options?.random
  return (
    <dialog
      ref={dialogRef}
      className="shop creator"
      aria-labelledby="adventure-title"
      onClose={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <header className="shop-header">
        <h2 id="adventure-title">New Adventure</h2>
        <span className="shop-purse" />
        <button type="button" className="shop-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </header>

      <div className="shop-panel">
        <fieldset className="creator-classes">
          <legend>Type of adventure</legend>
          {ADVENTURE_TYPES.map((t) => {
            const problem = startProblem(state, t) ?? mapProblem?.(t) ?? null
            return (
              <label
                key={t}
                className={`creator-class${type === t ? ' creator-class-selected' : ''}${problem ? ' creator-class-disabled' : ''}`}
              >
                <input
                  type="radio"
                  name="adventure-type"
                  checked={type === t}
                  disabled={!!problem}
                  onChange={() => setType(t)}
                />
                <strong>{ADVENTURE_TYPE_INFO[t].name}</strong>
                <span>{ADVENTURE_TYPE_INFO[t].description}</span>
                {t === 'urban' && here && !problem && (
                  <span>
                    In {here.name}, heat {here.heat}.
                  </span>
                )}
                {problem && <span className="creator-warning">{problem}</span>}
              </label>
            )
          })}
        </fieldset>

        {needsCityName && (
          <CityFields value={city} onChange={setCity} placeholder="Where does this adventure take place?" />
        )}

        {options && r && (
          <fieldset className="creator-classes adventure-threat">
            <legend>Threat level (T)</legend>
            <label className={`creator-class${choice === 'level' ? ' creator-class-selected' : ''}`}>
              <input type="radio" name="threat" checked={choice === 'level'} onChange={() => setChoice('level')} />
              <strong>T {options.byLevel}</strong>
              <span>Equal to your level ({heroLevel}).</span>
            </label>
            <label className={`creator-class${choice === 'random' ? ' creator-class-selected' : ''}`}>
              <input type="radio" name="threat" checked={choice === 'random'} onChange={() => setChoice('random')} />
              <strong>T {r.threat}</strong>
              <span>
                Randomized: level {heroLevel} {formatModifier(r.shift)} (2d4: {r.first} − {r.second}
                {heroLevel + r.shift < r.threat ? ', raised to the minimum of 1' : ''}).
              </span>
            </label>
          </fieldset>
        )}
      </div>

      <footer className="creator-footer">
        <button
          type="button"
          className="creator-primary"
          disabled={!canStart}
          title={needsCityName && !city.name.trim() ? 'Name the city first' : undefined}
          onClick={start}
        >
          Start adventure
        </button>
      </footer>
    </dialog>
  )
}
