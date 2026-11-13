import { getItemCatalog } from '../data/catalogRegistry'
import { findEffect, type EffectDefinition } from '../game/player'
import {
  applyEffects,
  applyEffectsProblem,
  describeRoll,
  type DurationOutcome,
  type EffectsOutcome,
  type HeroForEffectsApply,
} from './applyEffects'
import { CLASSES, type ClassDefinition } from './classes'
import { defaultRng, rollDice, type DiceRoll, type Rng } from './dice'
import { TIME_UNITS, type TimeUnit } from './effects'

/**
 * Spells (from the item catalog; today spells/*.json). Every BF spell is data.
 *
 * Like potions, a spell has no mechanics of its own: it lists **effect keys** from Effect/effect.json.
 * Spells and potions that do the same thing share the effect (the clairvoyance spell and potion both
 * apply `clairvoyance`). Casting applies the effects through rules/applyEffects.ts:
 * - on the caster: healing, statuses (source 'spell', with the rolled duration and caster level), cures;
 * - on another creature or an area: everything is described for the DM.
 * Spells whose results aren't a state (fireball, teleport…) may list no effects; their description is
 * the note.
 */

/** BF saving throw categories (monsters "save as" a class; the DM rolls for them). */
export const SAVE_CATEGORIES = {
  death_ray: 'Death Ray or Poison',
  wands: 'Magic Wands',
  paralysis: 'Paralysis or Petrify',
  dragon_breath: 'Dragon Breath',
  spells: 'Spells',
} as const
export type SaveCategory = keyof typeof SAVE_CATEGORIES

/** A save the spell's targets make (described; the DM rolls it). */
export type SpellSave = {
  against: SaveCategory
  /** What a successful save does. */
  result: 'negates' | 'half' | 'partial'
  /** Extra detail, e.g. "-2 if cast at a single target". */
  note?: string
}

/**
 * Who a spell can affect:
 * - `self`: always the caster (or the caster among others, like bless);
 * - `any`: the caster or another creature (touch spells, haste…); the player chooses when casting;
 * - `others`: other creatures, objects or an area, never the caster.
 */
export const SPELL_TARGETS = ['self', 'any', 'others'] as const
export type SpellTarget = (typeof SPELL_TARGETS)[number]

/** Durations without a number. "instantaneous": nothing lasts; the others: no set end. */
export const DURATION_KEYWORDS = ['instantaneous', 'permanent', 'special', 'concentration'] as const
export type DurationKeyword = (typeof DURATION_KEYWORDS)[number]

/**
 * A timed duration: `base` (number or dice) + `per_level` × floor(caster level ÷ `every_levels`),
 * in `unit`s, at least 1. E.g. "1 round/level" = {unit: round, per_level: 1};
 * "level+1d4 rounds" = {unit: round, base: "1d4", per_level: 1}; "1 turn/4 levels" =
 * {unit: turn, per_level: 1, every_levels: 4}; "2d8 turns" = {unit: turn, base: "2d8"}.
 */
export type TimedDuration = {
  unit: TimeUnit
  base?: number | string
  per_level?: number
  every_levels?: number
}
export type SpellDuration = DurationKeyword | TimedDuration

const SAVE_RESULTS = { negates: 'negates', half: 'for half', partial: 'for a partial effect' } as const

/** "Save vs. Spells negates (-2 if cast at a single target)" */
export const describeSpellSave = (s: SpellSave) =>
  `Save vs. ${SAVE_CATEGORIES[s.against]} ${SAVE_RESULTS[s.result]}${s.note ? ` (${s.note})` : ''}`

/** One form of a spell as authored (the normal form, or its reverse). */
type SpellFormFields = {
  name: string
  range?: string
  target?: SpellTarget
  duration?: SpellDuration
  /** Effect keys from Effect/effect.json. Default none. */
  effects?: string[]
  save?: SpellSave
  /** What it does, in our own words (shown in info windows; a note when cast at others). */
  description: string
}

/** As authored. */
export type SpellEntry = SpellFormFields & {
  key: string
  /** Spell list key (from the class data's `spell_list`) → spell level, e.g. {"cleric_spell_list": 4}. */
  levels: Record<string, number>
  range: string
  target: SpellTarget
  duration: SpellDuration
  /** Reversible spells (BF's asterisk): the reverse form. Range and duration are inherited unless set. */
  reverse?: SpellFormFields
}

export type ResolvedSpellForm = {
  name: string
  range: string
  target: SpellTarget
  duration: SpellDuration
  /** "1 round/level", "2d8 turns", "permanent" */
  durationText: string
  effects: EffectDefinition[]
  save: SpellSave | null
  description: string
}

export type ResolvedSpell = ResolvedSpellForm & {
  key: string
  levels: Readonly<Record<string, number>>
  reverse: ResolvedSpellForm | null
}

/** Every spell list a class can use (from the class data). */
export const knownSpellLists = (): Set<string> => new Set(CLASSES.flatMap((c) => c.spell_list))

const isDice = (v: string) => rollDice(v, () => 0) !== null

/** Validates a duration. Throws on bad data. */
function checkDuration(d: unknown, fail: (msg: string) => never): SpellDuration {
  if (typeof d === 'string') {
    if (!(DURATION_KEYWORDS as readonly string[]).includes(d)) fail(`unknown duration "${d}"`)
    return d as DurationKeyword
  }
  if (typeof d !== 'object' || d === null) return fail('needs a duration')
  const t = d as TimedDuration
  if (!TIME_UNITS.includes(t.unit)) fail(`unknown duration unit "${t.unit}"`)
  if (t.base === undefined && !t.per_level) fail('a timed duration needs a base or per_level')
  if (typeof t.base === 'number' && !(t.base >= 0)) fail('duration base must be ≥ 0')
  if (typeof t.base === 'string' && !isDice(t.base)) fail(`duration base "${t.base}" isn't dice`)
  if (t.per_level !== undefined && !(t.per_level > 0)) fail('per_level must be > 0')
  if (t.every_levels !== undefined && !(Number.isInteger(t.every_levels) && t.every_levels >= 1)) {
    fail('every_levels must be a whole number ≥ 1')
  }
  return t
}

const plural = (unit: string, n: number | string) => (n === 1 ? unit : `${unit}s`)

/** "1 round/level", "6 turns + 1/level", "level+1d4 rounds"-style text for a duration. */
export function formatSpellDuration(d: SpellDuration): string {
  if (typeof d === 'string') return d
  const every = d.every_levels ?? 1
  const perWhat = every === 1 ? '/level' : `/${every} levels`
  // "1 round/level", "1 turn/4 levels"
  if (d.base === undefined) return `${d.per_level} ${plural(d.unit, d.per_level ?? 0)}${perWhat}`
  // "2d8 turns", "6 turns + 1/level"
  const base = `${d.base} ${plural(d.unit, d.base)}`
  return d.per_level ? `${base} + ${d.per_level}${perWhat}` : base
}

/** Rolls (or computes) a spell's duration for a caster level. */
export function rollSpellDuration(d: SpellDuration, casterLevel: number, rng: Rng = defaultRng): DurationOutcome {
  if (typeof d === 'string') return { duration: null, roll: null, text: d }
  let roll: DiceRoll | null = null
  let base = 0
  if (typeof d.base === 'string') {
    roll = rollDice(d.base, rng)
    if (!roll) throw new Error(`can't roll duration "${d.base}"`)
    base = roll.total
  } else if (typeof d.base === 'number') {
    base = d.base
  }
  const perLevel = (d.per_level ?? 0) * Math.floor(casterLevel / (d.every_levels ?? 1))
  const amount = Math.max(1, base + perLevel)
  // Audit trail only when something was added up: "1d4 = 2 (2) + 3 (level) = 5 rounds", "6 + 3 (level) = 9 turns".
  const baseText = roll ? describeRoll(roll) : d.base !== undefined ? String(base) : ''
  const sum = baseText && perLevel ? `${baseText} + ${perLevel} (level) = ` : roll ? `${baseText} = ` : ''
  const text = `${sum}${amount} ${plural(d.unit, amount)}`
  return { duration: { amount, unit: d.unit }, roll, text }
}

function resolveForm(
  f: SpellFormFields,
  inherit: { range: string; target: SpellTarget; duration: SpellDuration } | null,
  fail: (msg: string) => never,
): ResolvedSpellForm {
  if (!f.name) fail('needs a name')
  if (!f.description) fail(`"${f.name}" needs a description`)
  const target = f.target ?? inherit?.target
  if (!target || !SPELL_TARGETS.includes(target)) fail(`"${f.name}": target must be one of ${SPELL_TARGETS.join(', ')}`)
  const range = f.range ?? inherit?.range
  if (!range) fail(`"${f.name}" needs a range`)
  const duration = checkDuration(f.duration ?? inherit?.duration, fail)
  if (f.effects !== undefined && !Array.isArray(f.effects)) fail('effects must be a list')
  const effects = (f.effects ?? []).map(
    (k) => findEffect(k) ?? fail(`unknown effect "${k}" (see Effect/effect.json)`),
  )
  if (f.save) {
    if (!(f.save.against in SAVE_CATEGORIES)) fail(`unknown save category "${f.save.against}"`)
    if (!['negates', 'half', 'partial'].includes(f.save.result)) fail('save result must be "negates", "half" or "partial"')
  }
  return {
    name: f.name,
    range: range!,
    target: target!,
    duration,
    durationText: formatSpellDuration(duration),
    effects,
    save: f.save ?? null,
    description: f.description,
  }
}

/** Validates an entry (spell lists, levels, effects, durations, saves). Throws on bad data. */
export function resolveSpell(e: SpellEntry, lists: ReadonlySet<string> = knownSpellLists()): ResolvedSpell {
  const fail = (msg: string): never => {
    throw new Error(`spell "${e.key}": ${msg}`)
  }
  const levelEntries = Object.entries(e.levels ?? {})
  if (!levelEntries.length) fail('needs at least one spell list in "levels"')
  for (const [list, level] of levelEntries) {
    if (!lists.has(list)) fail(`unknown spell list "${list}" (see the class data's spell_list)`)
    if (!(Number.isInteger(level) && level >= 1 && level <= 9)) fail(`level for "${list}" must be 1–9`)
  }
  const main = resolveForm(e, null, fail)
  return {
    key: e.key,
    levels: e.levels,
    ...main,
    reverse: e.reverse ? resolveForm(e.reverse, main, fail) : null,
  }
}

export const allSpells = (): readonly ResolvedSpell[] => getItemCatalog().spells
export const findSpell = (key: string): ResolvedSpell | undefined => getItemCatalog().spellIndex.get(key)

/** Spells on a list (optionally of one level), by level then name. */
export function spellsOnList(list: string, level?: number): ResolvedSpell[] {
  return allSpells()
    .filter((s) => s.levels[list] !== undefined && (level === undefined || s.levels[list] === level))
    .sort((a, b) => a.levels[list] - b.levels[list] || a.name.localeCompare(b.name))
}

/** The level at which a class casts this spell (lowest over its lists), or null if it can't. */
export function classSpellLevel(spell: ResolvedSpell, cls: ClassDefinition | undefined): number | null {
  const levels = (cls?.spell_list ?? []).map((l) => spell.levels[l]).filter((n) => n !== undefined)
  return levels.length ? Math.min(...levels) : null
}

export type CastOptions = {
  /** Cast the reverse form (cause light wounds, bane…). */
  reversed?: boolean
  /** Cast on the caster (only for `self` and `any` spells; `self` spells always are). */
  onSelf?: boolean
  casterLevel: number
  hero: HeroForEffectsApply
}

export type CastResult =
  | ({
      ok: true
      /** The form cast (normal or reversed). */
      form: ResolvedSpellForm
      onSelf: boolean
      /** One auditable line, e.g. "Cure Light Wounds on self: 1d6+1 = 6 (5+1) → heals 2 HP (3 → 5)". */
      log: string
    } & Omit<EffectsOutcome, 'parts'>)
  | { ok: false; error: string }

/**
 * Works out what casting a spell does. Pure: the caller sets HP, adds the statuses (source 'spell',
 * with `duration` and `casterLevel`) and ends the `removes` statuses.
 */
export function castSpell(spell: ResolvedSpell, o: CastOptions, rng: Rng = defaultRng): CastResult {
  const form = o.reversed ? spell.reverse : spell
  if (!form) return { ok: false, error: `${spell.name} has no reverse form.` }
  if (form.target === 'others' && o.onSelf) return { ok: false, error: `${form.name} can't be cast on yourself.` }
  const onSelf = form.target === 'self' || (form.target === 'any' && !!o.onSelf)
  const target = onSelf ? 'self' : 'other'
  const problem = applyEffectsProblem(form.effects, target, o.hero)
  if (problem) return { ok: false, error: problem }

  const { parts, ...outcome } = applyEffects({
    effects: form.effects,
    target,
    hero: o.hero,
    casterLevel: o.casterLevel,
    duration: () => rollSpellDuration(form.duration, o.casterLevel, rng),
    rng,
  })
  if (!form.effects.length) {
    outcome.notes.push(form.description)
    parts.push(form.durationText === 'instantaneous' ? 'cast' : `lasts ${form.durationText}`)
  }
  if (form.save && !onSelf) {
    outcome.notes.push(
      `${describeSpellSave(form.save)}.`,
    )
  }
  return {
    ok: true,
    form,
    onSelf,
    ...outcome,
    log: `${form.name}${form.target === 'any' ? (onSelf ? ' on self' : ' on target') : ''}: ${parts.join('; ')}`,
  }
}
