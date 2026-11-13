/** Carrying capacity in pounds (lb) before any Strength or trait adjustment. */
export const DEFAULT_CAPACITY_LB = 60
/** Pounds of capacity gained (or lost) per point of Strength modifier. */
export const CAPACITY_LB_PER_STR_MOD = 20
/** Stat key used by trait bonuses that raise carrying capacity (see traits/traits.json). */
export const CAPACITY_STAT = 'capacity'

/**
 * capacity = 60 + 20 × STR modifier + trait bonus
 * (a missing STR score counts as modifier 0).
 */
export function computeCapacityLb(strMod: number, traitBonusLb = 0): number {
  return DEFAULT_CAPACITY_LB + CAPACITY_LB_PER_STR_MOD * strMod + traitBonusLb
}
