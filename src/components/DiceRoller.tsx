import { useState, type FormEvent } from 'react'
import { useHeroActions } from '../game/HeroActionsContext'
import { checkBreakdown, rollDiceExpression } from '../rules/diceRoller'
import {
  DIFFICULTIES,
  DIFFICULTY_LABELS,
  ROLLS,
  describeRoll,
  resolveRoll,
  type Difficulty,
  type RollDefinition,
  type RollMode,
} from '../rules/rolls'
import './DiceRoller.css'

type Entry = {
  id: string
  title: string
  /** "3 + 6 + 1 = 10" */
  breakdown: string
  /** The full audit line (which modifier is which). */
  detail: string | null
  success?: boolean
}

const MAX_HISTORY = 30

/** "nature roll" → "Nature"; "wisdom save" → "Wisdom save". */
const shortName = (r: RollDefinition) => {
  const n = r.name.replace(/ roll$/, '')
  return n.charAt(0).toUpperCase() + n.slice(1)
}

const ABILITIES = ROLLS.filter((r) => !r.attack && r.key.endsWith('_check'))
const SKILLS = ROLLS.filter((r) => !r.attack && !r.key.endsWith('_save') && !r.key.endsWith('_check'))
const SAVES = ROLLS.filter((r) => !r.attack && r.key.endsWith('_save'))

/**
 * The dice roller: type any dice ("1d4 + 2" → "3 + 2 = 5"), or click a check to roll it with the hero's
 * modifiers (2d8 + SH ability mod + traits + best specialist), optionally against a difficulty.
 * The history is kept until the page reloads.
 */
export default function DiceRoller() {
  const heroActions = useHeroActions()
  const [text, setText] = useState('1d20')
  const [error, setError] = useState<string | null>(null)
  const [difficulty, setDifficulty] = useState<Difficulty | ''>('')
  const [mode, setMode] = useState<RollMode>('normal')
  const [history, setHistory] = useState<Entry[]>([])

  const push = (e: Omit<Entry, 'id'>) =>
    setHistory((h) => [{ ...e, id: crypto.randomUUID() }, ...h].slice(0, MAX_HISTORY))

  const rollFree = (ev: FormEvent) => {
    ev.preventDefault()
    const r = rollDiceExpression(text)
    if ('error' in r) {
      setError(r.error)
      return
    }
    setError(null)
    push({ title: r.expression, breakdown: r.breakdown, detail: null })
  }

  const rollCheck = (roll: RollDefinition) => {
    const modifiers = heroActions.current()?.rollModifiers(roll.key) ?? []
    const dc = difficulty ? DIFFICULTIES[difficulty] : undefined
    const result = resolveRoll({ roll, modifiers, mode, dc })
    push({ title: shortName(roll), breakdown: checkBreakdown(result), detail: describeRoll(result), success: result.success })
  }

  const checkButtons = (rolls: readonly RollDefinition[]) => (
    <div className="dice-checks">
      {rolls.map((r) => (
        <button key={r.key} type="button" onClick={() => rollCheck(r)} title={`Roll ${r.dice} + ${r.stat} modifier and bonuses`}>
          {shortName(r)}
        </button>
      ))}
    </div>
  )

  const latest = history[0]

  return (
    <div className="dice-roller">
      <form className="dice-free" onSubmit={rollFree}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Dice to roll"
          placeholder="1d4 + 2"
          spellCheck={false}
        />
        <button type="submit" className="creator-primary">
          Roll
        </button>
      </form>
      {error && <p className="combat-error">{error}</p>}

      {latest && (
        <div
          className={`dice-latest${latest.success === true ? ' dice-success' : latest.success === false ? ' dice-failure' : ''}`}
          aria-live="polite"
        >
          <span className="dice-latest-title">{latest.title}</span>
          <span className="dice-latest-result">{latest.breakdown}</span>
          {latest.success !== undefined && <strong>{latest.success ? 'Success' : 'Failure'}</strong>}
          {latest.detail && <span className="plot-note">{latest.detail}</span>}
        </div>
      )}

      <h3>Quick checks</h3>
      <div className="dice-options">
        <label>
          Difficulty{' '}
          <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty | '')}>
            <option value="">none (just the total)</option>
            {(Object.keys(DIFFICULTIES) as Difficulty[]).map((d) => (
              <option key={d} value={d}>
                {DIFFICULTY_LABELS[d]} ({DIFFICULTIES[d]})
              </option>
            ))}
          </select>
        </label>
        <label>
          <select value={mode} onChange={(e) => setMode(e.target.value as RollMode)} aria-label="Advantage">
            <option value="normal">Normal</option>
            <option value="advantage">Advantage</option>
            <option value="disadvantage">Disadvantage</option>
          </select>
        </label>
      </div>
      <h4>Abilities</h4>
      {checkButtons(ABILITIES)}
      <h4>Skills</h4>
      {checkButtons(SKILLS)}
      <h4>Saves</h4>
      {checkButtons(SAVES)}

      {history.length > 1 && (
        <>
          <h3>
            Earlier rolls{' '}
            <button type="button" className="plot-redraw" onClick={() => setHistory([])}>
              clear
            </button>
          </h3>
          <ol className="dice-history">
            {history.slice(1).map((e) => (
              <li key={e.id} title={e.detail ?? undefined}>
                <strong>{e.title}</strong>: {e.breakdown}
                {e.success !== undefined && (e.success ? ' (success)' : ' (failure)')}
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  )
}
