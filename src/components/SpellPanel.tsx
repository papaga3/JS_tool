import ItemIcon from './ItemIcon'
import { useState, type ReactNode } from 'react'
import { SPELL_LEVEL_LABELS } from '../character/character'
import type { ClassDefinition } from '../rules/classes'
import { spellInfo } from '../rules/itemInfo'
import {
  castChoices,
  finishPreparing,
  castsSpells,
  preparableSpells,
  prepareSpell,
  slotsByLevel,
  startNewDay,
  type CastChoice,
  type SpellPrep,
} from '../rules/spellPrep'
import { classSpellLevel, findSpell, type ResolvedSpell } from '../rules/spells'
import { LEARN_SPELL_COST_CP } from '../rules/scrolls'
import { formatMoney } from '../rules/money'
import { useItemInfo } from './itemInfo/ItemInfoContext'
import { useWorld } from '../game/WorldContext'
import { passDays } from '../rules/travel'

type Props = {
  cls: ClassDefinition | undefined
  level: number
  /** Spells per day per spell level 1–6 (class table). */
  slotsPerDay: readonly number[]
  prep: SpellPrep
  /** Spell keys in the spellbook (Magic User). */
  spellbook: readonly string[]
  onChange: (prep: SpellPrep) => void
  /** Casts the spell in a slot; returns the log line (or an error) to show. */
  onCast: (spellLevel: number, index: number, choice: CastChoice) => string
}

/**
 * The Spells section: slots per day, today's prepared spells (prepare on a new day, then cast), and the
 * spells the class knows. Rules are in src/rules/spellPrep.ts.
 */
export default function SpellPanel({ cls, level, slotsPerDay, prep, spellbook, onChange, onCast }: Props) {
  const bindItemInfo = useItemInfo()
  const { updateWorld } = useWorld()
  const [log, setLog] = useState<string | null>(null)
  // The chosen way to cast each slot ("<level>-<index>" → index into castChoices).
  const [choiceIdx, setChoiceIdx] = useState<Record<string, number>>({})
  const known = preparableSpells(cls, slotsPerDay, spellbook)
  const usesBook = cls?.spells_known === 'spellbook'
  const slots = slotsByLevel(prep, slotsPerDay)
  const casts = castsSpells(cls)
  const hasSlots = slotsPerDay.some((n) => n > 0)

  const perDay = (
    <div
      className="cs-slots"
      title={cls ? `Spells per day for a level ${level} ${cls.class_name}` : 'Choose a class'}
    >
      {SPELL_LEVEL_LABELS.map((label, i) => (
        <div className="cs-line" key={label}>
          <span>{label}:</span>
          <output className="cs-computed" aria-label={`${label} level spells per day`}>
            {cls ? slotsPerDay[i] : ''}
          </output>
        </div>
      ))}
    </div>
  )

  let body: ReactNode
  if (!cls) body = <p className="cs-spell-note">Choose a class to see its spells.</p>
  else if (!casts) body = <p className="cs-spell-note">A {cls.class_name} doesn't cast spells.</p>
  else if (!hasSlots) body = <p className="cs-spell-note">No spells per day at level {level}.</p>
  else
    body = (
      <>
        <div className="cs-spell-day">
          {prep.preparing ? (
            <>
              <span>
                <strong>Preparing:</strong> choose a spell for each slot (the same spell may fill several).
              </span>
              <button type="button" className="cs-add" onClick={() => onChange(finishPreparing(prep))}>
                Done preparing
              </button>
            </>
          ) : (
            <>
              <span>Prepared for today. Cast spells come back, and you may change preparations, on a new day.</span>
              <button
                type="button"
                className="cs-add"
                onClick={() => {
                  onChange(startNewDay(prep))
                  // New day moves the global clock forward a day (user, 2026-11-15).
                  updateWorld((w) => passDays(w, 1))
                  setLog('A new day: all slots are ready; prepare your spells.')
                }}
              >
                New day
              </button>
            </>
          )}
        </div>

        <div className="cs-prepared">
          {slots.map((lvlSlots, j) =>
            lvlSlots.length === 0 ? null : (
              <div className="cs-prepared-level" key={j}>
                <h3>
                  {SPELL_LEVEL_LABELS[j]} level <small>({lvlSlots.length}/day)</small>
                </h3>
                <ol>
                  {lvlSlots.map((slot, i) => {
                    const spell = slot.key ? findSpell(slot.key) : undefined
                    const id = `${j + 1}-${i}`
                    if (prep.preparing)
                      return (
                        <li key={i} className="cs-prepared-slot">
                          <select
                            aria-label={`${SPELL_LEVEL_LABELS[j]} level slot ${i + 1}`}
                            value={slot.key ?? ''}
                            onChange={(e) =>
                              onChange(prepareSpell(prep, cls, slotsPerDay, j + 1, i, e.target.value || null, spellbook))
                            }
                          >
                            <option value="">— empty —</option>
                            {known[j]?.spells.map((s) => (
                              <option key={s.key} value={s.key}>
                                {s.name}
                                {s.reverse ? '*' : ''}
                              </option>
                            ))}
                          </select>
                          {spell && <SpellInfoMark spell={spell} cls={cls} />}
                        </li>
                      )
                    if (!spell)
                      return (
                        <li key={i} className="cs-prepared-slot cs-slot-empty">
                          — empty —
                        </li>
                      )
                    const choices = castChoices(spell)
                    const picked = Math.min(choiceIdx[id] ?? 0, choices.length - 1)
                    return (
                      <li key={i} className={`cs-prepared-slot${slot.used ? ' cs-slot-used' : ''}`}>
                        <span {...bindItemInfo(spellInfo(spell, cls))} className="cs-slot-name has-item-info">
                          <ItemIcon category="spells" itemKey={spell.key} size={18} />
                          {spell.name}
                          {spell.reverse ? '*' : ''}
                        </span>
                        {slot.used ? (
                          <span className="cs-slot-cast">cast</span>
                        ) : (
                          <>
                            {choices.length > 1 && (
                              <select
                                aria-label={`How to cast ${spell.name}`}
                                value={picked}
                                onChange={(e) => setChoiceIdx((c) => ({ ...c, [id]: Number(e.target.value) }))}
                              >
                                {choices.map((c, k) => (
                                  <option key={k} value={k}>
                                    {c.label}
                                  </option>
                                ))}
                              </select>
                            )}
                            <button
                              type="button"
                              className="cs-armor-action"
                              onClick={() => setLog(onCast(j + 1, i, choices[picked]))}
                            >
                              Cast
                            </button>
                          </>
                        )}
                      </li>
                    )
                  })}
                </ol>
              </div>
            ),
          )}
        </div>
        {log && (
          <p className="cs-roll-log" role="status">
            {log}
          </p>
        )}

        {usesBook ? (
          <details className="cs-known" open={spellbook.length === 0 || undefined}>
            <summary>Spellbook ({spellbook.length} {spellbook.length === 1 ? 'spell' : 'spells'})</summary>
            {spellbook.length === 0 && (
              <p className="cs-spell-note">
                Empty. Learn spells from scrolls in your Gear ({formatMoney(LEARN_SPELL_COST_CP)} each); you can
                only prepare spells in your spellbook.
              </p>
            )}
            {spellbookByLevel(spellbook, cls).map((g) => (
              <SpellGroup key={g.level} level={g.level} spells={g.spells} cls={cls} />
            ))}
          </details>
        ) : (
          <details className="cs-known">
            <summary>
              Spells known: every {cls.class_name} spell up to level {known.length} (
              {known.reduce((n, g) => n + g.spells.length, 0)})
            </summary>
            {known.map((g) => (
              <SpellGroup key={g.level} level={g.level} spells={g.spells} cls={cls} />
            ))}
            <p className="cs-spell-note">* Reversible: choose the reversed form when casting.</p>
          </details>
        )}
      </>
    )

  return (
    <section className="cs-spells">
      <h2>Spells</h2>
      {perDay}
      {body}
    </section>
  )
}

/** The spellbook's spells grouped by the class's spell level (all levels, even ones not castable now). */
function spellbookByLevel(book: readonly string[], cls: ClassDefinition) {
  const groups = new Map<number, ResolvedSpell[]>()
  for (const key of book) {
    const s = findSpell(key)
    const lvl = s ? classSpellLevel(s, cls) : null
    if (!s || lvl === null) continue
    groups.set(lvl, [...(groups.get(lvl) ?? []), s])
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a - b)
    .map(([level, spells]) => ({ level, spells: spells.sort((a, b) => a.name.localeCompare(b.name)) }))
}

function SpellGroup({ level, spells, cls }: { level: number; spells: ResolvedSpell[]; cls: ClassDefinition }) {
  const bindItemInfo = useItemInfo()
  return (
    <div className="cs-known-level">
      <h3>{SPELL_LEVEL_LABELS[level - 1]} level</h3>
      <ul>
        {spells.map((s) => (
          <li key={s.key} {...bindItemInfo(spellInfo(s, cls))} className="has-item-info">
            <ItemIcon category="spells" itemKey={s.key} size={18} />
            {s.name}
            {s.reverse && <span title={`Reversible: ${s.reverse.name}`}>*</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** A small ⓘ for a spell picked in a dropdown (options can't show the info window themselves). */
function SpellInfoMark({ spell, cls }: { spell: ResolvedSpell; cls: ClassDefinition }) {
  const bindItemInfo = useItemInfo()
  const bindings = bindItemInfo(spellInfo(spell, cls))
  return (
    <span {...bindings} className={`${bindings.className} cs-info-mark`} aria-label={`${spell.name} details`} role="button">
      <ItemIcon category="spells" itemKey={spell.key} size={18} fallback="ⓘ" />
    </span>
  )
}
