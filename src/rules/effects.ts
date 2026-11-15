/**
 * Effect mechanics (the `effect` object in Effect/effect.json) and how active effects change the
 * hero's stats. Potions and spells apply effects by key, so the same effect can come from either.
 */

/** A saving throw an effect calls for (5e-style roll, see rules/rolls.ts). */
export type SaveMechanic = {
  dc: number
  /**
   * Who saves: "drinker" (the hero; rolled automatically, success = effect resisted) or
   * "target" (the creature affected, e.g. by a control potion; the DM rolls it).
   */
  who: 'drinker' | 'target'
  /** Drinker saves: roll key from rolls.json, e.g. "constitution_save". */
  roll?: string
}

/** Stat fields an effect (or one of its level rows) can set. */
export type StatMechanics = {
  /** Added to Armor Class (negative = penalty). */
  bonus_AC?: number
  /** Added to every attack roll (shown in Attack Bonus). */
  attack?: number
  /** Added to melee and thrown attack rolls. */
  melee_attack?: number
  /** Added to melee and thrown damage. */
  melee_damage?: number
  /** Temporary hit dice (damage comes off them first; the DM tracks them). */
  temp_hit_dice?: number
  /** Added to every check and save (2d8 rolls that aren't attacks). */
  checks?: number
  /** Added to ranged (missile) attack rolls. */
  ranged_attack?: number
  /** Added to world-map travel speed % (sick: −50). */
  travel_speed?: number
}

/** Class- and level-dependent override, e.g. heroism for low-level Fighters. First match wins. */
export type ClassLevelBonus = {
  /** class_name from the class data, e.g. "Fighter". */
  class: string
  /** Applies at this level or lower. */
  max_level: number
  attack?: number
  temp_hit_dice?: number
}

/**
 * Caster-level override, e.g. bless gives +2 instead of +1 from caster level 7. The row with the
 * highest `min_level` the caster has reached wins; its fields replace the base values.
 */
export type CasterLevelBonus = { min_level: number } & StatMechanics

export type EffectMechanics = StatMechanics & {
  /** Instant healing dice, read through the SH damage table (rules/healing.ts). */
  heal?: string
  /** Added to the healing roll per caster level, before the table lookup (cure serious wounds). */
  heal_per_level?: number
  /** Instant: restores all HP but this many (dice), e.g. the heal spell's "all but 1d4". */
  heal_all_but?: string
  /** Instant: ends every active status with these effect keys (cures, remove curse…). */
  removes?: string[]
  by_class_level?: ClassLevelBonus[]
  by_caster_level?: CasterLevelBonus[]
  save?: SaveMechanic
  /** No foraging, hunting or fishing while active (snow blind). */
  no_foraging?: boolean
}

/** How long a lasting effect lasts. Units follow BF: a round is 10 seconds, a turn 10 minutes. */
export const TIME_UNITS = ['round', 'minute', 'turn', 'hour', 'day', 'year'] as const
export type TimeUnit = (typeof TIME_UNITS)[number]
export type EffectDuration = { amount: number; unit: TimeUnit }

/** "9 turns", "1 round" */
export const formatDuration = (d: EffectDuration) => `${d.amount} ${d.unit}${d.amount === 1 ? '' : 's'}`

/** The stats effects can raise. */
export const EFFECT_STATS = [
  'bonusAc',
  'attack',
  'meleeAttack',
  'meleeDamage',
  'tempHitDice',
  'checks',
  'rangedAttack',
  'travelSpeed',
] as const
export type EffectStat = (typeof EFFECT_STATS)[number]
export type EffectStatValues = Record<EffectStat, number>

export type HeroForEffects = { className: string; level: number }

const ZERO: EffectStatValues = {
  bonusAc: 0,
  attack: 0,
  meleeAttack: 0,
  meleeDamage: 0,
  tempHitDice: 0,
  checks: 0,
  rangedAttack: 0,
  travelSpeed: 0,
}

const statValues = (m: StatMechanics): Partial<EffectStatValues> => ({
  ...(m.bonus_AC !== undefined ? { bonusAc: m.bonus_AC } : {}),
  ...(m.attack !== undefined ? { attack: m.attack } : {}),
  ...(m.melee_attack !== undefined ? { meleeAttack: m.melee_attack } : {}),
  ...(m.melee_damage !== undefined ? { meleeDamage: m.melee_damage } : {}),
  ...(m.temp_hit_dice !== undefined ? { tempHitDice: m.temp_hit_dice } : {}),
  ...(m.checks !== undefined ? { checks: m.checks } : {}),
  ...(m.ranged_attack !== undefined ? { rangedAttack: m.ranged_attack } : {}),
  ...(m.travel_speed !== undefined ? { travelSpeed: m.travel_speed } : {}),
})

/**
 * What one effect gives this hero (class/level overrides applied). `casterLevel` is the level of
 * whoever created the effect (a spell's caster); it defaults to the hero's level.
 */
export function effectStatValues(
  m: EffectMechanics | null | undefined,
  hero: HeroForEffects,
  casterLevel: number = hero.level,
): EffectStatValues {
  if (!m) return ZERO
  const values: EffectStatValues = { ...ZERO, ...statValues(m) }
  const row = m.by_class_level?.find((r) => r.class === hero.className && hero.level <= r.max_level)
  if (row) {
    if (row.attack !== undefined) values.attack = row.attack
    if (row.temp_hit_dice !== undefined) values.tempHitDice = row.temp_hit_dice
  }
  const casterRow = (m.by_caster_level ?? [])
    .filter((r) => casterLevel >= r.min_level)
    .sort((a, b) => b.min_level - a.min_level)[0]
  if (casterRow) Object.assign(values, statValues(casterRow))
  return values
}

/** One stat's total and which effect(s) gave it. */
export type EffectBonus = { amount: number; source: string | null }
export type EffectBonuses = Record<EffectStat, EffectBonus>

export type ActiveEffectForBonuses = {
  name: string
  mechanics: EffectMechanics | null | undefined
  casterLevel?: number
}

/**
 * Bonuses from all active effects. **The same stat doesn't stack: the highest bonus counts**
 * (two potions of giant strength still give +5), and likewise only the worst penalty counts
 * (bane twice is still −1). A bonus and a penalty to the same stat combine. Different stats combine.
 */
export function activeEffectBonuses(
  active: readonly ActiveEffectForBonuses[],
  hero: HeroForEffects,
): EffectBonuses {
  type Pick = { amount: number; source: string | null }
  const best = Object.fromEntries(EFFECT_STATS.map((s) => [s, { amount: 0, source: null }])) as Record<EffectStat, Pick>
  const worst = Object.fromEntries(EFFECT_STATS.map((s) => [s, { amount: 0, source: null }])) as Record<EffectStat, Pick>
  for (const a of active) {
    const values = effectStatValues(a.mechanics, hero, a.casterLevel)
    for (const stat of EFFECT_STATS) {
      if (values[stat] > best[stat].amount) best[stat] = { amount: values[stat], source: a.name }
      if (values[stat] < worst[stat].amount) worst[stat] = { amount: values[stat], source: a.name }
    }
  }
  return Object.fromEntries(
    EFFECT_STATS.map((s) => {
      const sources = [best[s].source, worst[s].source].filter((x): x is string => x !== null)
      return [s, { amount: best[s].amount + worst[s].amount, source: sources.length ? sources.join(', ') : null }]
    }),
  ) as EffectBonuses
}
