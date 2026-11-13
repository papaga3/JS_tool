/**
 * Preparing and casting spells (pure). BFRPG Part 3: the slot table is spells cast per day; each
 * morning the caster prepares spells to fill the slots. A prepared spell is used up when cast; uncast
 * ones stay prepared. User decisions:
 * - A Cleric (`spells_known: "all"`) may prepare any spell on its list of a level it has slots for.
 * - A Magic User (`spells_known: "spellbook"`) only spells in its spellbook (learned from scrolls).
 * - Each slot holds one spell; several slots may hold the same spell.
 * - Preparations can be changed only on a new day (the "New day" button), not mid-day.
 * - A reversible spell is prepared once; normal or reversed is chosen when casting.
 */
import type { ClassDefinition } from './classes'
import { allSpells, classSpellLevel, type ResolvedSpell, type ResolvedSpellForm } from './spells'

/** One slot: the spell prepared in it (null = empty) and whether it has been cast today. */
export type PreparedSlot = { key: string | null; used: boolean }

/** Stored on the character. `slots[j]` = the slots of spell level j+1. */
export type SpellPrep = {
  slots: PreparedSlot[][]
  /** True while preparing (after "New day", until done or the first cast). */
  preparing: boolean
}

/** A new character starts its first day preparing. */
export const emptySpellPrep = (): SpellPrep => ({ slots: [], preparing: true })

/** Highest spell level with at least one slot per day (0 if none). */
export function highestSpellLevel(slotsPerDay: readonly number[]): number {
  let top = 0
  slotsPerDay.forEach((n, j) => {
    if (n > 0) top = j + 1
  })
  return top
}

/** Whether the class prepares spells at all (whole list or spellbook). */
export const castsSpells = (cls: ClassDefinition | undefined) =>
  cls?.spells_known === 'all' || cls?.spells_known === 'spellbook'

/**
 * Spells the class can prepare, by spell level (1 up to the highest it has slots for): its whole list
 * (Cleric) or the spells in `spellbook` (Magic User). Non-casters get [].
 */
export function preparableSpells(
  cls: ClassDefinition | undefined,
  slotsPerDay: readonly number[],
  spellbook: readonly string[] = [],
): { level: number; spells: ResolvedSpell[] }[] {
  if (!castsSpells(cls)) return []
  const top = highestSpellLevel(slotsPerDay)
  const byLevel = Array.from({ length: top }, (_, j) => ({ level: j + 1, spells: [] as ResolvedSpell[] }))
  const inBook = cls?.spells_known === 'spellbook' ? new Set(spellbook) : null
  for (const s of allSpells()) {
    if (inBook && !inBook.has(s.key)) continue
    const lvl = classSpellLevel(s, cls)
    if (lvl !== null && lvl <= top) byLevel[lvl - 1].spells.push(s)
  }
  for (const g of byLevel) g.spells.sort((a, b) => a.name.localeCompare(b.name))
  return byLevel
}

const cleanSlot = (v: unknown): PreparedSlot => {
  const o = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>
  return { key: typeof o.key === 'string' && o.key ? o.key : null, used: o.used === true }
}

/**
 * Today's slots, one array per spell level sized to the slots per day. Missing slots are empty;
 * slots beyond today's count (e.g. after losing a level) are left out. Tolerates damaged saves.
 */
export function slotsByLevel(prep: SpellPrep, slotsPerDay: readonly number[]): PreparedSlot[][] {
  return slotsPerDay.map((n, j) => {
    const stored = Array.isArray(prep.slots?.[j]) ? prep.slots[j] : []
    return Array.from({ length: n }, (_, i) => cleanSlot(stored[i]))
  })
}

/**
 * Puts a spell in a slot (null empties it). Only while preparing, and only a spell the class can
 * prepare at exactly that level. Returns the same object when nothing changes.
 */
export function prepareSpell(
  prep: SpellPrep,
  cls: ClassDefinition | undefined,
  slotsPerDay: readonly number[],
  level: number,
  index: number,
  key: string | null,
  spellbook: readonly string[] = [],
): SpellPrep {
  if (!prep.preparing) return prep
  const slots = slotsByLevel(prep, slotsPerDay)
  if (!slots[level - 1] || index < 0 || index >= slots[level - 1].length) return prep
  if (key !== null) {
    const ok = preparableSpells(cls, slotsPerDay, spellbook).some(
      (g) => g.level === level && g.spells.some((s) => s.key === key),
    )
    if (!ok) return prep
  }
  slots[level - 1][index] = { key, used: false }
  return { ...prep, slots }
}

/** A new day: every cast spell is ready again (uncast ones stay prepared) and preparing opens. */
export function startNewDay(prep: SpellPrep): SpellPrep {
  return {
    preparing: true,
    slots: (prep.slots ?? []).map((lvl) => (Array.isArray(lvl) ? lvl.map((s) => ({ ...cleanSlot(s), used: false })) : [])),
  }
}

/** Ends preparing: preparations are locked until the next new day. */
export const finishPreparing = (prep: SpellPrep): SpellPrep => (prep.preparing ? { ...prep, preparing: false } : prep)

/**
 * Marks a slot's spell as cast. Casting also ends preparing. Returns the same object if the slot is
 * empty or already used.
 */
export function markSpellCast(
  prep: SpellPrep,
  slotsPerDay: readonly number[],
  level: number,
  index: number,
): SpellPrep {
  const slots = slotsByLevel(prep, slotsPerDay)
  const slot = slots[level - 1]?.[index]
  if (!slot || !slot.key || slot.used) return prep
  slots[level - 1][index] = { ...slot, used: true }
  return { slots, preparing: false }
}

/** One way to cast a prepared spell. */
export type CastChoice = { label: string; reversed: boolean; onSelf: boolean; form: ResolvedSpellForm }

/**
 * The ways a spell can be cast: its normal form and, if reversible, its reverse; a form that may
 * target anyone gives "on self" and "on another".
 */
export function castChoices(spell: ResolvedSpell): CastChoice[] {
  const forms: [ResolvedSpellForm, boolean][] = [[spell, false]]
  if (spell.reverse) forms.push([spell.reverse, true])
  return forms.flatMap(([form, reversed]) => {
    if (form.target === 'self') return [{ label: `${form.name} (self)`, reversed, onSelf: true, form }]
    if (form.target === 'others') return [{ label: form.name, reversed, onSelf: false, form }]
    return [
      { label: `${form.name} on self`, reversed, onSelf: true, form },
      { label: `${form.name} on another`, reversed, onSelf: false, form },
    ]
  })
}
