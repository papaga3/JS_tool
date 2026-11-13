/** A dice expression like "1d8", "2d6+1" or "1d4-1". */
export type Dice = { count: number; sides: number; modifier: number }

/** Parses "XdY", "XdY+Z" or "XdY-Z" (count defaults to 1, e.g. "d6"). Returns null otherwise. */
export function parseDice(text: string): Dice | null {
  const m = /^\s*(\d*)d(\d+)\s*([+-]\s*\d+)?\s*$/i.exec(text)
  if (!m) return null
  return {
    count: m[1] ? Number(m[1]) : 1,
    sides: Number(m[2]),
    modifier: m[3] ? Number(m[3].replace(/\s/g, '')) : 0,
  }
}

/** Highest possible roll, e.g. 1d8 → 8, 2d6+1 → 13. */
export const diceMax = (d: Dice) => d.count * d.sides + d.modifier

export type CappedDamage = {
  /** Damage the hero actually deals. */
  damage: string
  /** True when the class cap replaced the weapon's damage. */
  capped: boolean
}

/**
 * Applies a class's `max_weapon_damage`: if the weapon's highest roll exceeds the cap's,
 * the cap's dice are used instead (e.g. a Magic User's 1d8 sword deals 1d4).
 * "none", empty, or unparseable values mean no cap.
 */
export function capWeaponDamage(weaponDamage: string, maxWeaponDamage: string | undefined): CappedDamage {
  const weapon = parseDice(weaponDamage)
  const cap = maxWeaponDamage ? parseDice(maxWeaponDamage) : null
  if (!weapon || !cap || diceMax(weapon) <= diceMax(cap)) {
    return { damage: weaponDamage, capped: false }
  }
  return { damage: maxWeaponDamage!.trim(), capped: true }
}

/** Adds a flat bonus to a dice expression: ("1d8", 1) → "1d8+1", ("1d6+1", -2) → "1d6-1". */
export function addDamageBonus(damage: string, bonus: number): string {
  if (bonus === 0) return damage
  const d = parseDice(damage)
  if (!d) return `${damage}${bonus > 0 ? '+' : ''}${bonus}`
  const mod = d.modifier + bonus
  return `${d.count}d${d.sides}${mod === 0 ? '' : mod > 0 ? `+${mod}` : mod}`
}

/**
 * Damage a weapon deals: the class cap applies to the weapon's own dice first, then the weapon's
 * enchantment is added (a Magic User's +1 sword deals 1d4+1). Under Scarlet Heroes the flat
 * bonus goes on one die before the damage-table lookup.
 */
export function weaponDamage(
  baseDamage: string,
  enchantment: number,
  maxWeaponDamage: string | undefined,
): CappedDamage {
  const { damage, capped } = capWeaponDamage(baseDamage, maxWeaponDamage)
  return { damage: addDamageBonus(damage, enchantment), capped }
}
