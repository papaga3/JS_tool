import type { EffectDefinition } from '../game/player'
import { defaultRng, rollDice, type DiceRoll, type Rng } from './dice'
import type { EffectDuration } from './effects'
import { applyHealing, shDamagePoints } from './healing'
import {
  describeRoll as describeD20Roll,
  findRoll,
  heroRollModifiers,
  resolveRoll,
  type AbilityScores,
  type RollModifier,
  type RollResult,
} from './rolls'

/**
 * Applying a list of effects (Effect/effect.json) from one source: a potion drunk, a spell cast.
 * Shared so a spell and a potion with the same effect behave the same way.
 *
 * - On the hero (`target: 'self'`): healing changes HP, lasting effects become statuses, `removes`
 *   ends statuses, and saves the hero makes ("drinker" saves) are rolled; a success resists that effect.
 * - On another creature (`target: 'other'`): nothing changes on the sheet; every effect is described
 *   for the DM (healing is still rolled, so the result can be read off).
 * Pure: the caller changes HP and the status list.
 */

export type HeroForEffectsApply = {
  currentHp: number | null
  maxHp: number | null
  scores?: AbilityScores
  /** Extra modifiers the hero has for a roll (rolls.json key): traits, specialists… */
  rollBonuses?: (rollKey: string) => RollModifier[]
}

/** The duration of lasting effects, worked out only if some lasting effect applies. */
export type DurationOutcome = {
  /** Null = no set end (permanent, special, concentration). */
  duration: EffectDuration | null
  roll: DiceRoll | null
  /** For the log, e.g. "1d6+6 = 9 (3+6) turns" or "permanent". */
  text: string
}

export type AppliedStatus = { key: string; duration?: EffectDuration; casterLevel?: number }

export type EffectsOutcome = {
  /** Healing of the hero that happened, if any. */
  healing: { roll: DiceRoll | null; healed: number; from: number; to: number } | null
  /** Lasting effects to apply to the hero as statuses. */
  statuses: AppliedStatus[]
  /** Status effect keys to end on the hero (cures, remove curse…). */
  removes: string[]
  /** The duration roll for the lasting effects, if any. */
  durationRoll: DiceRoll | null
  /** What the DM resolves, described for the player. */
  notes: string[]
  /** Saves the hero rolled (e.g. vs. poison). A success means that effect was resisted. */
  saves: { effect: string; result: RollResult }[]
  /** Log fragments, joined by the caller into one auditable line. */
  parts: string[]
}

export type ApplyEffectsOptions = {
  effects: readonly EffectDefinition[]
  target: 'self' | 'other'
  hero: HeroForEffectsApply
  /** The caster's level (spells); scales healing and some bonuses. Potions have none. */
  casterLevel?: number
  duration: () => DurationOutcome
  rng?: Rng
}

const NO_SCORES: AbilityScores = { str: null, dex: null, con: null, int: null, wis: null, cha: null }

/** Why these effects can't be applied to the hero right now (HP not filled in), or null. */
export function applyEffectsProblem(
  effects: readonly EffectDefinition[],
  target: 'self' | 'other',
  hero: HeroForEffectsApply,
): string | null {
  if (target !== 'self') return null
  const heals = effects.filter((e) => e.instant && (e.effect?.heal || e.effect?.heal_all_but))
  if (heals.length && hero.currentHp === null) return 'Fill in your current HP first: this heals you.'
  if (heals.some((e) => e.effect?.heal_all_but) && hero.maxHp === null) {
    return 'Choose a class first: this heals up to your max HP.'
  }
  return null
}

export function applyEffects(o: ApplyEffectsOptions): EffectsOutcome {
  const rng = o.rng ?? defaultRng
  const self = o.target === 'self'
  const out: EffectsOutcome = {
    healing: null,
    statuses: [],
    removes: [],
    durationRoll: null,
    notes: [],
    saves: [],
    parts: [],
  }

  // The hero's own saves (2d8 + ability mod + trait/specialist bonuses vs DC): a success resists that effect entirely.
  const applied = o.effects.filter((e) => {
    const save = e.effect?.save
    if (!self || save?.who !== 'drinker') return true
    const roll = save.roll ? findRoll(save.roll) : undefined
    if (!roll) throw new Error(`effect "${e.key}": save roll "${save.roll}" isn't in rolls.json`)
    const result = resolveRoll({
      roll,
      modifiers: [...heroRollModifiers(roll, o.hero.scores ?? NO_SCORES), ...(o.hero.rollBonuses?.(roll.key) ?? [])],
      dc: save.dc,
      rng,
    })
    out.saves.push({ effect: e.key, result })
    out.parts.push(`${describeD20Roll(result)} → ${result.success ? `resists ${e.name}` : `${e.name} takes hold`}`)
    return !result.success
  })

  let hp = o.hero.currentHp
  for (const e of applied.filter((x) => x.instant)) {
    const m = e.effect
    let described = false
    if (m?.heal) {
      const roll = rollDice(m.heal, rng)
      if (!roll) throw new Error(`effect "${e.key}": can't roll healing dice "${m.heal}"`)
      const bonus = (m.heal_per_level ?? 0) * (o.casterLevel ?? 0)
      const healed = shDamagePoints(roll.total + bonus)
      const rolled = `${describeRoll(roll)}${bonus ? ` +${bonus} (level) = ${roll.total + bonus}` : ''}`
      if (self && hp !== null) {
        const to = applyHealing(hp, healed, o.hero.maxHp)
        out.healing = { roll, healed, from: hp, to }
        out.parts.push(`${rolled} → heals ${healed} HP (${hp} → ${to})`)
        hp = to
      } else {
        out.parts.push(`${rolled} → the target heals ${healed} HP`)
      }
      described = true
    }
    if (m?.heal_all_but) {
      const roll = rollDice(m.heal_all_but, rng)
      if (!roll) throw new Error(`effect "${e.key}": can't roll dice "${m.heal_all_but}"`)
      // Healing is reverse damage (user, 2026-11-16): the HP left unhealed is read through the damage table too.
      const missing = shDamagePoints(roll.total)
      if (self && hp !== null && o.hero.maxHp !== null) {
        const to = Math.max(hp, o.hero.maxHp - missing)
        out.healing = { roll, healed: to - hp, from: hp, to }
        out.parts.push(`all but ${describeRoll(roll)} → ${missing} HP → ${hp} → ${to}`)
        hp = to
      } else {
        out.parts.push(`the target is healed to all but ${describeRoll(roll)} → ${missing} HP`)
      }
      described = true
    }
    if (m?.removes?.length) {
      if (self) out.removes.push(...m.removes)
      out.parts.push(`ends ${m.removes.join(', ')}`)
      described = true
    }
    // Instant effects with no mechanics here (poison, longevity…) are resolved by the DM.
    if (!described || !self) out.notes.push(e.description ?? e.name)
    if (!described) out.parts.push(e.name)
  }

  const lasting = applied.filter((e) => !e.instant)
  if (lasting.length) {
    const d = o.duration()
    out.durationRoll = d.roll
    const names = lasting.map((e) => e.name).join(', ')
    if (self) {
      for (const e of lasting) {
        out.statuses.push({
          key: e.key,
          ...(d.duration ? { duration: d.duration } : {}),
          ...(o.casterLevel !== undefined ? { casterLevel: o.casterLevel } : {}),
        })
      }
      out.parts.push(`${names} for ${d.text}`)
    } else {
      out.parts.push(`target ${names} for ${d.text}`)
      for (const e of lasting) out.notes.push(`${e.name}: ${e.description ?? 'see the spell'}`)
    }
  }
  return out
}

/** "1d6+1 = 6 (5+1)" */
export function describeRoll(r: DiceRoll): string {
  const mod = r.modifier ? `${r.modifier > 0 ? '+' : ''}${r.modifier}` : ''
  return `${r.dice} = ${r.total} (${r.rolls.join('+')}${mod})`
}
