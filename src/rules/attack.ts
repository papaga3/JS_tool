import {
  findRoll,
  rollStatModifier,
  type AbilityScores,
  type RollDefinition,
  type RollModifier,
  type RollStat,
} from './rolls'
import { weaponAttackBonus, type ResolvedWeapon } from './weapons'

/**
 * The stat a weapon attack uses: of the weapon's attack_roll_stat list, the one with the highest
 * (Scarlet Heroes) modifier. Ties go to the stat listed first.
 */
export function bestAttackStat(
  stats: readonly RollStat[],
  scores: AbilityScores,
): { stat: RollStat; modifier: number } {
  let best = { stat: stats[0], modifier: rollStatModifier(scores, stats[0]) }
  for (const stat of stats.slice(1)) {
    const modifier = rollStatModifier(scores, stat)
    if (modifier > best.modifier) best = { stat, modifier }
  }
  return best
}

/**
 * Roll type and modifiers for attacking with a weapon. Ranged weapons and thrown melee weapons use
 * range_attack_roll (so ranged helpers like the archer apply); other melee uses melee_attack_roll.
 * Modifiers: the best attack stat, the hero's attack bonus, and the weapon's atk + enchantment.
 */
export function weaponAttackModifiers(
  weapon: ResolvedWeapon,
  scores: AbilityScores,
  attackBonus: number,
  { thrown = false }: { thrown?: boolean } = {},
): { roll: RollDefinition; modifiers: RollModifier[] } {
  const rollKey =
    weapon.category === 'ranged' || thrown ? 'range_attack_roll' : 'melee_attack_roll'
  const roll = findRoll(rollKey)
  if (!roll) throw new Error(`rolls.json is missing "${rollKey}"`)
  const { stat, modifier } = bestAttackStat(weapon.attack_roll_stat, scores)
  return {
    roll,
    modifiers: [
      { source: stat, amount: modifier },
      { source: 'attack bonus', amount: attackBonus },
      { source: weapon.name, amount: weaponAttackBonus(weapon) },
    ],
  }
}

/**
 * Situational attack bonuses for display, e.g. base 1 with { melee: 2, thrown: 0, ranged: 0 }
 * → "+3 melee". Kinds with the same total are joined ("+3 melee/thrown"); kinds with no extra are
 * left out. Empty string when there's nothing to add.
 */
export function attackBonusVariants(
  base: number,
  extras: { melee: number; thrown: number; ranged: number },
): string {
  const groups = new Map<number, string[]>()
  for (const kind of ['melee', 'thrown', 'ranged'] as const) {
    if (!extras[kind]) continue
    const total = base + extras[kind]
    groups.set(total, [...(groups.get(total) ?? []), kind])
  }
  return [...groups].map(([total, kinds]) => `${total >= 0 ? '+' : ''}${total} ${kinds.join('/')}`).join(', ')
}
