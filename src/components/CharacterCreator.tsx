import ItemIcon from './ItemIcon'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { ABILITIES, ABILITY_LABELS, type Ability, type Character } from '../character/character'
import {
  formatModifier,
  getAbilityModifier,
  MODIFIER_SYSTEM_LABELS,
  type ModifierSystem,
} from '../rules/abilityModifiers'
import {
  ABILITY_USES,
  buildNewCharacter,
  describeAbilityRoll,
  GUARANTEED_SCORE,
  rollAbilityScores,
  rollStartingMoney,
  startingClassStats,
  startingSpellChoices,
  startingSpellCount,
  STARTING_SPELLS_BASE,
  suggestedOrder,
  type AbilityRoll,
} from '../rules/characterCreation'
import { CLASSES, classKeyAbilities, computeAttackBonus, findClass, formatSpecial, type ClassDefinition } from '../rules/classes'
import { describeRoll } from '../rules/applyEffects'
import { formatMoney } from '../rules/money'
import { spellInfo } from '../rules/itemInfo'
import { useItemInfo } from './itemInfo/ItemInfoContext'
import { DEFAULT_START_TOWN } from '../rules/world'
import './CharacterCreator.css'

type Props = {
  open: boolean
  onClose: () => void
  modSystem: ModifierSystem
  /** Called with the finished character; it replaces the current one. */
  /** `townName`: the start town of the new game (default Kau; user: can be renamed at a new game). */
  onCreate: (character: Character, townName: string) => void
}

type Step = 'class' | 'abilities' | 'spells' | 'summary'
/** The steps for a class: spellbook casters (Magic User) also pick starting spells. */
const stepsFor = (cls: ClassDefinition | undefined): { key: Step; label: string }[] =>
  (
    [
      ['class', 'Class'],
      ['abilities', 'Abilities'],
      ...(cls?.spells_known === 'spellbook' ? [['spells', 'Spells']] : []),
      ['summary', 'Summary'],
    ] as [Step, string][]
  ).map(([key, label], i) => ({ key, label: `${i + 1}. ${label}` }))

/** What a class's armor/weapon allow-list means, in words. */
const allowList = (list: readonly string[]) =>
  list.includes('*') ? 'any' : list.length === 0 ? 'none' : list.map((k) => k.replace(/_/g, ' ')).join(', ')

/**
 * The "Create character" menu. Steps: pick a class → roll 4d6-drop-lowest ×6 (the highest becomes 16
 * if none reached it) and arrange the results among the abilities → summary with SH max HP, attack bonus,
 * Fray Die and 3d6 × 10 gp. Creating replaces the current character.
 * Dice are rolled once per opening (going back keeps them).
 */
export default function CharacterCreator({ open, onClose, modSystem, onCreate }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const bindItemInfo = useItemInfo()
  const [step, setStep] = useState<Step>('class')
  const [townName, setTownName] = useState(DEFAULT_START_TOWN)
  const [className, setClassName] = useState('')
  const [rolls, setRolls] = useState<AbilityRoll[] | null>(null)
  /** order[i] = index into `rolls` assigned to ABILITIES[i]. */
  const [order, setOrder] = useState<number[]>(() => ABILITIES.map((_, i) => i))
  const [money, setMoney] = useState<ReturnType<typeof rollStartingMoney> | null>(null)
  /** Starting spellbook picks (spell keys), for spellbook casters. */
  const [picked, setPicked] = useState<string[]>([])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      // A fresh start each time the menu opens.
      setStep('class')
      setClassName('')
      setRolls(null)
      setOrder(ABILITIES.map((_, i) => i))
      setMoney(null)
      setPicked([])
      dialog.showModal()
    }
    if (!open && dialog.open) dialog.close()
  }, [open])

  const cls = findClass(className)
  const scores = rolls
    ? (Object.fromEntries(ABILITIES.map((a, i) => [a, rolls[order[i]].total])) as Record<Ability, number>)
    : null
  const mod = (score: number) => getAbilityModifier(score, modSystem) ?? 0
  const stats = cls && scores ? startingClassStats(cls, mod(scores.con)) : null
  // Starting spells: 2 + INT mod. Picks beyond the count (e.g. after moving INT down) are dropped.
  const spellChoices = startingSpellChoices(cls)
  const spellCount = scores ? startingSpellCount(cls, mod(scores.int)) : 0
  const needSpells = Math.min(spellCount, spellChoices.length)
  const spellbook = picked.filter((k) => spellChoices.some((s) => s.key === k)).slice(0, spellCount)
  const spellsDone = spellbook.length === needSpells
  const steps = stepsFor(cls)
  const usesSpells = steps.some((s) => s.key === 'spells')
  const spellNames = spellbook.map((k) => spellChoices.find((s) => s.key === k)?.name).join(', ')
  const togglePick = (key: string) =>
    setPicked(spellbook.includes(key) ? spellbook.filter((k) => k !== key) : [...spellbook, key])

  const goAbilities = () => {
    if (!rolls) setRolls(rollAbilityScores())
    setStep('abilities')
  }
  const goSummary = () => {
    if (!money) setMoney(rollStartingMoney())
    setStep('summary')
  }
  /** After the abilities: the spells step for spellbook casters, otherwise the summary. */
  const afterAbilities = () => (usesSpells ? setStep('spells') : goSummary())
  /** Swaps the results of two abilities. */
  const swap = (i: number, j: number) =>
    setOrder((o) => {
      if (j < 0 || j >= o.length) return o
      const next = [...o]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
  /**
   * Drag and drop: grab a score and drop it on another ability's row to swap the two. Pointer events
   * (not the HTML drag API) so it also works with touch; ▲ ▼ and "swap with…" remain for the keyboard.
   */
  const [drag, setDrag] = useState<{ from: number; over: number | null; x: number; y: number } | null>(null)
  const rowUnder = (x: number, y: number): number | null => {
    const row = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-ability-row]')
    return row ? Number(row.dataset.abilityRow) : null
  }
  const startDrag = (i: number) => (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    setDrag({ from: i, over: i, x: e.clientX, y: e.clientY })
  }
  const moveDrag = (e: PointerEvent<HTMLElement>) => {
    if (!drag) return
    setDrag({ ...drag, over: rowUnder(e.clientX, e.clientY), x: e.clientX, y: e.clientY })
  }
  const endDrag = (e: PointerEvent<HTMLElement>) => {
    if (!drag) return
    const target = rowUnder(e.clientX, e.clientY)
    if (target !== null && target !== drag.from) swap(drag.from, target)
    setDrag(null)
  }
  /** Puts the results in order, highest first (Str, Dex, Con, Int, Wis, Cha). */
  const sortHighFirst = () =>
    rolls && setOrder(rolls.map((_, i) => i).sort((a, b) => rolls[b].total - rolls[a].total))
  const keyAbilities = classKeyAbilities(cls)
  const useSuggested = () => rolls && setOrder(suggestedOrder(rolls, keyAbilities))

  const create = () => {
    if (!cls || !scores || !money) return
    if (usesSpells && !spellsDone) return
    onCreate(buildNewCharacter({ cls, scores, moneyCp: money.cp, conMod: mod(scores.con), spellbook }), townName.trim() || DEFAULT_START_TOWN)
  }

  const reachable = (s: Step) =>
    s === 'class' ||
    (s === 'abilities'
      ? !!cls
      : s === 'spells'
        ? !!cls && !!rolls
        : !!cls && !!rolls && (!usesSpells || spellsDone))

  return (
    <dialog
      ref={dialogRef}
      className="shop creator"
      aria-labelledby="creator-title"
      onClose={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <header className="shop-header">
        <h2 id="creator-title">Create Character</h2>
        <span className="shop-purse" />
        <button type="button" className="shop-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </header>
      <nav className="shop-tabs" aria-label="Steps">
        {steps.map((s) => (
          <button
            key={s.key}
            type="button"
            aria-selected={step === s.key}
            disabled={!reachable(s.key)}
            onClick={() => (s.key === 'abilities' ? goAbilities() : s.key === 'summary' ? goSummary() : setStep(s.key))}
          >
            {s.label}
          </button>
        ))}
      </nav>

      <div className="shop-panel">
        {step === 'class' && (
          <fieldset className="creator-classes">
            <legend>Pick a class</legend>
            {CLASSES.map((c) => (
              <ClassCard key={c.class_name} cls={c} selected={c.class_name === className} onPick={setClassName} />
            ))}
          </fieldset>
        )}

        {step === 'abilities' && rolls && (
          <div className="creator-abilities">
            <p className="creator-help">
              Rolled 4d6 six times, dropping the lowest die. If no roll reached {GUARANTEED_SCORE}, the highest
              became {GUARANTEED_SCORE}. Drag a score onto another ability to swap them (or use ▲ ▼) to suit your {cls?.class_name ?? 'class'}.
              Modifiers use the {MODIFIER_SYSTEM_LABELS[modSystem]} table.
            </p>
            {cls && keyAbilities.length > 0 && (
              <p className="creator-advice" role="note">
                <strong>Tip for a {cls.class_name}:</strong> put your best score in{' '}
                {ABILITY_LABELS[keyAbilities[0]]}
                {keyAbilities.length > 1 && `, then ${keyAbilities.slice(1).map((a) => ABILITY_LABELS[a]).join(', then ')}`}
                .
              </p>
            )}
            <table className="creator-table">
              <tbody>
                {ABILITIES.map((a, i) => {
                  const r = rolls[order[i]]
                  const isKey = keyAbilities.includes(a)
                  return (
                    <tr
                      key={a}
                      data-ability-row={i}
                      className={
                        [
                          isKey && 'creator-key-row',
                          drag?.from === i && 'creator-drag-from',
                          drag && drag.over === i && drag.from !== i && 'creator-drop-target',
                        ]
                          .filter(Boolean)
                          .join(' ') || undefined
                      }
                    >
                      <th scope="row">
                        {ABILITY_LABELS[a]}
                        {isKey && <span className="creator-key">key</span>}
                        <small className="creator-uses">{ABILITY_USES[a]}</small>
                      </th>
                      <td className="creator-score">
                        <span
                          className="creator-grab"
                          title={`${describeAbilityRoll(r)}. Drag onto another ability to swap.`}
                          onPointerDown={startDrag(i)}
                          onPointerMove={moveDrag}
                          onPointerUp={endDrag}
                          onPointerCancel={() => setDrag(null)}
                        >
                          {r.total}
                          {r.raised && <span className="creator-raised" title="Raised to 16"> ★</span>}
                        </span>
                      </td>
                      <td className="creator-mod">{formatModifier(mod(r.total))}</td>
                      <td className="creator-dice">{describeAbilityRoll(r)}</td>
                      <td className="creator-move">
                        <button
                          type="button"
                          aria-label={`Move ${ABILITY_LABELS[a]}'s score up`}
                          disabled={i === 0}
                          onClick={() => swap(i, i - 1)}
                        >
                          ▲
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${ABILITY_LABELS[a]}'s score down`}
                          disabled={i === ABILITIES.length - 1}
                          onClick={() => swap(i, i + 1)}
                        >
                          ▼
                        </button>
                        <select
                          aria-label={`Swap ${ABILITY_LABELS[a]} with`}
                          value=""
                          onChange={(e) => swap(i, Number(e.target.value))}
                        >
                          <option value="">swap with…</option>
                          {ABILITIES.map((b, j) =>
                            j === i ? null : (
                              <option key={b} value={j}>
                                {ABILITY_LABELS[b]} ({rolls[order[j]].total})
                              </option>
                            ),
                          )}
                        </select>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {drag && drag.over !== null && drag.over !== drag.from && (
              <p className="creator-help" role="status">
                Swap {ABILITY_LABELS[ABILITIES[drag.from]]} ({rolls[order[drag.from]].total}) with{' '}
                {ABILITY_LABELS[ABILITIES[drag.over]]} ({rolls[order[drag.over]].total})
              </p>
            )}
            {drag && (
              <span className="creator-drag-chip" style={{ left: drag.x, top: drag.y }} aria-hidden="true">
                {rolls[order[drag.from]].total}
              </span>
            )}
            {cls && keyAbilities.length > 0 && (
              <button type="button" className="creator-secondary" onClick={useSuggested}>
                Suggested for {cls.class_name}
              </button>
            )}{' '}
            <button type="button" className="creator-secondary" onClick={sortHighFirst}>
              Highest first
            </button>
          </div>
        )}

        {step === 'spells' && cls && scores && (
          <div className="creator-spells">
            <p className="creator-help">
              A {cls.class_name} starts with a spellbook: pick {spellCount} different first-level{' '}
              {spellCount === 1 ? 'spell' : 'spells'} (2 + Int modifier {formatModifier(mod(scores.int))}
              {STARTING_SPELLS_BASE + mod(scores.int) < 1 ? ', at least 1' : ''}). You can only prepare spells in
              your spellbook; learn more later from scrolls.
            </p>
            <p className="creator-advice" role="status">
              <strong>
                Chosen {spellbook.length} / {needSpells}
              </strong>
              {spellNames && `: ${spellNames}`}
            </p>
            <ul className="creator-spell-list">
              {spellChoices.map((s) => {
                const on = spellbook.includes(s.key)
                const full = !on && spellbook.length >= spellCount
                return (
                  <li key={s.key} {...bindItemInfo(spellInfo(s, cls))} className="has-item-info">
                    <label className={full ? 'creator-spell-full' : undefined}>
                      <input type="checkbox" checked={on} disabled={full} onChange={() => togglePick(s.key)} />
                      <ItemIcon category="spells" itemKey={s.key} size={18} />
                      {s.name}
                      {s.reverse ? '*' : ''}
                    </label>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {step === 'summary' && cls && scores && stats && money && (
          <div className="creator-summary">
            <dl>
              <dt>Class</dt>
              <dd>{cls.class_name}</dd>
              <dt>Abilities</dt>
              <dd>
                {ABILITIES.map((a) => `${ABILITY_LABELS[a]} ${scores[a]} (${formatModifier(mod(scores[a]))})`).join(' · ')}
              </dd>
              <dt>Max HP</dt>
              <dd>
                {stats.maxHp} <small>({cls.initial_HP} + CON {formatModifier(mod(scores.con))})</small>
              </dd>
              <dt>Attack bonus</dt>
              <dd>{formatModifier(stats.attackBonus)}</dd>
              <dt>Fray Die</dt>
              <dd>{stats.frayDie}</dd>
              {usesSpells && (
                <>
                  <dt>Spellbook</dt>
                  <dd>{spellNames || 'empty'}</dd>
                </>
              )}
              <dt>Starting money</dt>
              <dd>
                {formatMoney(money.cp)} <small>(3d6 × 10 gp: {describeRoll(money.roll)})</small>
              </dd>
              <dt>
                <label htmlFor="creator-town">Start town</label>
              </dt>
              <dd>
                <input
                  id="creator-town"
                  value={townName}
                  maxLength={40}
                  onChange={(e) => setTownName(e.target.value)}
                  placeholder={DEFAULT_START_TOWN}
                />{' '}
                <small>(a metropolis at the centre of the new world map)</small>
              </dd>
            </dl>
            <p className="creator-warning" role="note">
              Creating replaces the current character, and clears its status effects. This can't be undone.
            </p>
          </div>
        )}
      </div>

      <footer className="creator-footer">
        {step !== 'class' && (
          <button
            type="button"
            className="creator-secondary"
            onClick={() =>
              setStep(
                step === 'summary' ? (usesSpells ? 'spells' : 'abilities') : step === 'spells' ? 'abilities' : 'class',
              )
            }
          >
            Back
          </button>
        )}
        {step === 'class' && (
          <button type="button" className="creator-primary" disabled={!cls} onClick={goAbilities}>
            Next: roll abilities
          </button>
        )}
        {step === 'abilities' && (
          <button type="button" className="creator-primary" onClick={afterAbilities}>
            {usesSpells ? 'Next: spells' : 'Next: summary'}
          </button>
        )}
        {step === 'spells' && (
          <button
            type="button"
            className="creator-primary"
            disabled={!spellsDone}
            title={spellsDone ? undefined : `Pick ${needSpells - spellbook.length} more`}
            onClick={goSummary}
          >
            Next: summary
          </button>
        )}
        {step === 'summary' && (
          <button type="button" className="creator-primary" onClick={create}>
            Create character
          </button>
        )}
      </footer>
    </dialog>
  )
}

function ClassCard({
  cls,
  selected,
  onPick,
}: {
  cls: ClassDefinition
  selected: boolean
  onPick: (className: string) => void
}) {
  const special = cls.special.map(formatSpecial)
  return (
    <label className={`creator-class${selected ? ' creator-class-selected' : ''}`}>
      <input
        type="radio"
        name="creator-class"
        value={cls.class_name}
        checked={selected}
        onChange={() => onPick(cls.class_name)}
      />
      <strong>{cls.class_name}</strong>
      <span>
        HP {cls.initial_HP} + CON (+{cls.HP_gain}/level) · Attack bonus {formatModifier(computeAttackBonus(cls, 1))} ·
        Fray Die {cls.fray_die}
      </span>
      <span>
        Armor: {allowList(cls.armor)} · Weapons: {allowList(cls.weapon)}
        {cls.max_weapon_damage !== 'none' && ` (damage capped at ${cls.max_weapon_damage})`}
      </span>
      <span>
        {cls.spell_list.length ? 'Casts spells' : 'No spells'}
        {special.length > 0 && ` · ${special.join(', ')}`}
      </span>
    </label>
  )
}
