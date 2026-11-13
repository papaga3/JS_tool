import { getItemCatalog } from '../data/catalogRegistry'
import { findEffect, type EffectDefinition } from '../game/player'
import { defaultRng, rollDice, type Rng } from './dice'
import {
  applyEffects,
  applyEffectsProblem,
  describeRoll,
  type EffectsOutcome,
  type HeroForEffectsApply,
} from './applyEffects'

/**
 * Potions (from the item catalog; today items/potion/*.json). All BF potions exist as data so they can
 * turn up as treasure; only those with `shop: true` are sold.
 *
 * A potion doesn't do anything itself: it lists **effect keys** from Effect/effect.json, and drinking
 * applies those effects through the status system (rules/applyEffects.ts); spells share the same effects.
 * - Instant effects happen once (healing; others are reported for the DM).
 * - Lasting effects become status effect instances (source 'potion') with a rolled duration in turns.
 * One potion = one drink (no doses).
 */

/** BF: a potion lasts 1d6+6 turns unless its entry says otherwise. */
export const DEFAULT_POTION_DURATION = '1d6+6'
/** A vial: BF lists it among items where ten weigh 1 lb. */
export const DEFAULT_POTION_WEIGHT_LB = 0.1

/** As authored. */
export type PotionEntry = {
  key: string
  name: string
  /** Effect keys from Effect/effect.json. */
  effects: string[]
  /** Cost in cp. Required if sold in the shop; treasure-only potions may omit it. */
  cost?: number
  /** Sold in the shop. Default false (found as treasure only). */
  shop?: boolean
  /** Lb. Default 0.1. */
  weight?: number
  /** Duration of lasting effects, in turns (dice). Default 1d6+6. */
  duration?: string
  /** Cursed or a trap (e.g. delusion, poison). */
  cursed?: boolean
}

export type ResolvedPotion = {
  key: string
  name: string
  effects: EffectDefinition[]
  /** Null for treasure-only potions with no cost. */
  cost: number | null
  shop: boolean
  weight: number
  duration: string
  cursed: boolean
  /** Shop-table fields. */
  type: 'potion'
  typeName: string
}

/** Validates an entry (effect keys must exist, costs and dice must be valid). Throws on bad data. */
export function resolvePotion(e: PotionEntry): ResolvedPotion {
  const fail = (msg: string): never => {
    throw new Error(`potion "${e.key}": ${msg}`)
  }
  if (!Array.isArray(e.effects) || e.effects.length === 0) fail('needs at least one effect')
  const effects = e.effects.map((k) => findEffect(k) ?? fail(`unknown effect "${k}" (see Effect/effect.json)`))
  if (e.cost !== undefined && (!Number.isFinite(e.cost) || e.cost < 0)) fail('cost must be ≥ 0')
  if (e.shop && e.cost === undefined) fail('a potion sold in the shop needs a cost')
  const duration = e.duration ?? DEFAULT_POTION_DURATION
  if (!rollDice(duration, () => 0)) fail(`duration "${duration}" isn't a dice expression`)
  const weight = e.weight ?? DEFAULT_POTION_WEIGHT_LB
  if (!Number.isFinite(weight) || weight < 0) fail('weight must be ≥ 0')
  return {
    key: e.key,
    name: e.name,
    effects,
    cost: e.cost ?? null,
    shop: e.shop ?? false,
    weight,
    duration,
    cursed: e.cursed ?? false,
    type: 'potion',
    typeName: effects.map((x) => x.name).join(', '),
  }
}

export const allPotions = (): readonly ResolvedPotion[] => getItemCatalog().potions
export const findPotion = (key: string): ResolvedPotion | undefined =>
  getItemCatalog().potionIndex.get(key)
/** Potions sold in the shop (they always have a cost). */
export const shopPotions = (): readonly (ResolvedPotion & { cost: number })[] =>
  allPotions().filter((p): p is ResolvedPotion & { cost: number } => p.shop && p.cost !== null)

/** A potion the hero owns. */
export type OwnedPotion = { id: string; key: string }

export function potionWeightLb(owned: readonly OwnedPotion[]): number {
  return Math.round(owned.reduce((sum, o) => sum + (findPotion(o.key)?.weight ?? 0), 0) * 100) / 100
}

/** Whether drinking needs the hero's current HP (it heals). */
export const potionHeals = (p: ResolvedPotion) => p.effects.some((e) => e.instant && e.effect?.heal)

export type DrinkResult =
  | ({
      ok: true
      /** One auditable line, e.g. "potion of healing: 1d6+1 = 6 (5+1) → heals 2 HP (3 → 5)". */
      log: string
    } & Omit<EffectsOutcome, 'parts'>)
  | { ok: false; error: string }

/**
 * Works out what drinking a potion does (see applyEffects). Pure: the caller removes the potion,
 * sets HP and adds the statuses (duration in turns). `currentHp` null means it isn't filled in;
 * healing potions then refuse (nothing is used).
 */
export function drinkPotion(
  potion: ResolvedPotion,
  hero: HeroForEffectsApply,
  rng: Rng = defaultRng,
): DrinkResult {
  const problem = applyEffectsProblem(potion.effects, 'self', hero)
  if (problem) return { ok: false, error: problem }
  const { parts, ...outcome } = applyEffects({
    effects: potion.effects,
    target: 'self',
    hero,
    rng,
    duration: () => {
      const roll = rollDice(potion.duration, rng)!
      return { duration: { amount: roll.total, unit: 'turn' }, roll, text: `${describeRoll(roll)} turns` }
    },
  })
  return { ok: true, ...outcome, log: `${potion.name}: ${parts.join('; ')}` }
}
