/**
 * Spell scrolls (user decisions, 2026-11-13):
 * - Every spell a spellbook caster can learn (Magic User) has a matching scroll. Scrolls are derived
 *   from the spell data, so a new Magic User spell gets its scroll with no extra data.
 * - Scrolls are rewards (quests, dungeons), not sold in the shop.
 * - A Magic User carrying a scroll can pay `learn_spell_cost` (flags.json, cp; 100 gp) to copy the spell
 *   into their spellbook. This destroys the scroll.
 * - Only spells of a level the caster can already cast can be learned (BFRPG Part 8: "spells of higher
 *   levels may not be learned or added to the Magic-User's spellbook").
 * - Learning from another spellcaster comes later, with NPCs.
 */
import flags from '../../flags.json'
import { CLASSES, spellSlots, type ClassDefinition } from './classes'
import { formatMoney } from './money'
import { highestSpellLevel } from './spellPrep'
import { allSpells, classSpellLevel, findSpell, type ResolvedSpell } from './spells'

/** A scroll carried; `key` is the spell's key. */
export type OwnedScroll = { id: string; key: string }

/** cp to learn a spell from a scroll (flags.json). */
export const LEARN_SPELL_COST_CP: number = flags.learn_spell_cost

/** Weight of one scroll, lb. BFRPG gives none; same as a potion (Claude's choice). */
export const SCROLL_WEIGHT_LB = 0.1

/** Spell lists of the classes that keep a spellbook (spells_known "spellbook"). */
const spellbookLists = (): Set<string> =>
  new Set(CLASSES.filter((c) => c.spells_known === 'spellbook').flatMap((c) => c.spell_list))

/** Whether a spell has a scroll (it is on a spellbook caster's list). */
export const hasScroll = (spell: ResolvedSpell): boolean => {
  const lists = spellbookLists()
  return Object.keys(spell.levels).some((l) => lists.has(l))
}

/** Spells that have scrolls, by name. */
export const scrollSpells = (): ResolvedSpell[] =>
  allSpells()
    .filter(hasScroll)
    .sort((a, b) => a.name.localeCompare(b.name))

/** A scroll's spell level: its lowest level on a spellbook caster's list. */
export function scrollLevel(spell: ResolvedSpell): number {
  const lists = spellbookLists()
  const levels = Object.entries(spell.levels)
    .filter(([list]) => lists.has(list))
    .map(([, lvl]) => lvl)
  return levels.length ? Math.min(...levels) : 1
}

/**
 * Sellable spells (user, 2026-11-15): at a new game, 20 % of the scroll spells of each level (rounded up, at
 * least 1) are marked sellable; only their scrolls appear in shops. A spell master teaches any spell.
 */
export const SELLABLE_SPELL_SHARE = 0.2

export function pickSellableSpells(rng: () => number): string[] {
  const byLevel = new Map<number, string[]>()
  for (const s of scrollSpells()) {
    const lvl = scrollLevel(s)
    byLevel.set(lvl, [...(byLevel.get(lvl) ?? []), s.key])
  }
  const out: string[] = []
  for (const keys of byLevel.values()) {
    const n = Math.max(1, Math.ceil(keys.length * SELLABLE_SPELL_SHARE))
    const pool = [...keys]
    for (let k = 0; k < n && pool.length; k++) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0])
  }
  return out
}

/** The scroll's display name. */
export const scrollName = (spell: ResolvedSpell) => `Scroll of ${spell.name}`

/** The spell on an owned scroll, if it (still) has one. */
export function scrollSpell(key: string): ResolvedSpell | undefined {
  const s = findSpell(key)
  return s && hasScroll(s) ? s : undefined
}

export function scrollWeightLb(owned: readonly OwnedScroll[]): number {
  return Math.round(owned.filter((o) => scrollSpell(o.key)).length * SCROLL_WEIGHT_LB * 100) / 100
}

/**
 * Why the hero can't learn the spell on a scroll now, or null if they can. Checks: a spellbook class,
 * the spell is on its list, of a level it can cast, not already in the spellbook, and enough money.
 */
export function learnScrollProblem(
  spell: ResolvedSpell,
  hero: { cls: ClassDefinition | undefined; level: number; spellbook: readonly string[]; moneyCp: number },
): string | null {
  const { cls } = hero
  if (!cls) return 'Choose a class first'
  if (cls.spells_known !== 'spellbook') return `A ${cls.class_name} doesn't keep a spellbook`
  const lvl = classSpellLevel(spell, cls)
  if (lvl === null) return `Not a ${cls.class_name} spell`
  if (hero.spellbook.includes(spell.key)) return 'Already in your spellbook'
  const top = highestSpellLevel(spellSlots(cls, hero.level))
  if (lvl > top)
    return `A level ${lvl} spell: you can learn spells up to level ${top} (it rises with your level)`
  if (hero.moneyCp < LEARN_SPELL_COST_CP) return `Costs ${formatMoney(LEARN_SPELL_COST_CP)}`
  return null
}
