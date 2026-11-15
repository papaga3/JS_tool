import effectData from '../../Effect/effect.json'
import type { EffectDuration, EffectMechanics } from '../rules/effects'

/**
 * An effect definition from Effect/effect.json. Potions and spells apply effects by key,
 * so the same effect can come from different sources.
 */
export type EffectDefinition = {
  key: string
  name: string
  /** What it does, in plain words (shown in info windows). */
  description?: string
  /** Instant effects happen once (e.g. healing) and don't become a status; others last. */
  instant?: boolean
  effect: EffectMechanics | null
}

/** Where an active effect came from. Rule-driven sources are added/removed by the rules. */
export type EffectSource = 'encumbrance' | 'manual' | 'potion' | 'spell' | 'wilderness'

/** Optional details of one applied effect instance. */
export type EffectInstanceOptions = {
  /** What applied it, e.g. "potion of invisibility". */
  origin?: string
  /**
   * Rolled duration. Not counted down yet (there is no game clock). Absent = no set end
   * (permanent, special, concentration, or a manual effect).
   */
  duration?: EffectDuration
  /** Level of the spell's caster, for effects that scale with it (bless +2 from level 7). */
  casterLevel?: number
  /** World-map day (the global clock) at which the status ends on its own (wilderness events). */
  untilDay?: number
}

/**
 * One applied instance of an effect. Effects STACK: the same `key` may appear several
 * times (e.g. poisoned by two spiders); `id` tells the instances apart.
 */
export type ActiveStatusEffect = {
  id: string
  key: string
  name: string
  source: EffectSource
} & EffectInstanceOptions

/** The in-game player. Holds the player's active status effects. */
export type Player = {
  statusEffects: ActiveStatusEffect[]
}

/** An effect key with how many instances of it are active, in first-applied order. */
export type EffectStack = { key: string; name: string; count: number }

export const EFFECTS: readonly EffectDefinition[] = effectData as EffectDefinition[]
const EFFECT_INDEX = new Map(EFFECTS.map((e) => [e.key, e]))

export const ENCUMBERED = 'encumbered'

export function findEffect(key: string): EffectDefinition | undefined {
  return EFFECT_INDEX.get(key)
}

/** Sources the player may remove by hand (rule-driven ones are managed by their rule). */
export const isRemovableSource = (source: EffectSource) => source !== 'encumbrance'

export function createPlayer(): Player {
  return { statusEffects: [] }
}

const newEffectId = () => crypto.randomUUID()

export function hasStatusEffect(player: Player, key: string): boolean {
  return player.statusEffects.some((e) => e.key === key)
}

/** Number of stacked instances of `key`. */
export function countStatusEffect(player: Player, key: string): number {
  return player.statusEffects.filter((e) => e.key === key).length
}

/** Applies one more instance of an effect (stacks). No-op if the key is unknown. */
export function addStatusEffect(
  player: Player,
  key: string,
  source: EffectSource,
  options: EffectInstanceOptions = {},
): Player {
  const def = findEffect(key)
  if (!def) return player
  const instance: ActiveStatusEffect = { id: newEffectId(), key, name: def.name, source, ...options }
  return { ...player, statusEffects: [...player.statusEffects, instance] }
}

/** Removes a single effect instance by its id. */
export function removeStatusEffect(player: Player, id: string): Player {
  if (!player.statusEffects.some((e) => e.id === id)) return player
  return { ...player, statusEffects: player.statusEffects.filter((e) => e.id !== id) }
}

/** Removes every instance of `key`, optionally only those from one source. */
export function clearStatusEffect(player: Player, key: string, source?: EffectSource): Player {
  const matches = (e: ActiveStatusEffect) => e.key === key && (!source || e.source === source)
  if (!player.statusEffects.some(matches)) return player
  return { ...player, statusEffects: player.statusEffects.filter((e) => !matches(e)) }
}

/** Groups instances by key for display, e.g. [{ key: 'poisoned', count: 2 }]. */
export function groupStatusEffects(player: Player): EffectStack[] {
  const stacks = new Map<string, EffectStack>()
  for (const e of player.statusEffects) {
    const stack = stacks.get(e.key)
    if (stack) stack.count++
    else stacks.set(e.key, { key: e.key, name: e.name, count: 1 })
  }
  return [...stacks.values()]
}

/**
 * Keeps exactly one rule-driven "encumbered" while carrying more than capacity, and none
 * otherwise. Only touches the instance this rule owns (source 'encumbrance'), so encumbered
 * stacks applied by other sources are left alone. Returns the same object when nothing changes.
 */
export function syncEncumbrance(player: Player, carriedLb: number, capacityLb: number): Player {
  const owned = player.statusEffects.some(
    (e) => e.key === ENCUMBERED && e.source === 'encumbrance',
  )
  const over = carriedLb > capacityLb
  if (over && !owned) return addStatusEffect(player, ENCUMBERED, 'encumbrance')
  if (!over && owned) return clearStatusEffect(player, ENCUMBERED, 'encumbrance')
  return player
}

/** Removes statuses whose `untilDay` has been reached on the world-map clock. Same object if none ended. */
export function expireStatusEffects(player: Player, day: number): Player {
  const kept = player.statusEffects.filter((e) => e.untilDay === undefined || e.untilDay > day)
  return kept.length === player.statusEffects.length ? player : { ...player, statusEffects: kept }
}

/** True when an active status forbids foraging, hunting and fishing (snow blind). */
export const foragingBlocked = (player: Player): boolean =>
  player.statusEffects.some((e) => findEffect(e.key)?.effect?.no_foraging === true)
