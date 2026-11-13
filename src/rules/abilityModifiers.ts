// Ability score -> modifier tables.
// Each table is a list of inclusive score ranges. Scores outside 3-18 have no modifier.

export type ModifierSystem = 'scarletHeroes' | 'basicFantasy'

type ModifierRange = { min: number; max: number; mod: number }

export const MODIFIER_SYSTEM_LABELS: Record<ModifierSystem, string> = {
  scarletHeroes: 'Scarlet Heroes',
  basicFantasy: 'Basic Fantasy',
}

export const MODIFIER_TABLES: Record<ModifierSystem, readonly ModifierRange[]> = {
  // Scarlet Heroes values, as supplied by the user from the book.
  scarletHeroes: [
    { min: 3, max: 3, mod: -3 },
    { min: 4, max: 5, mod: -2 },
    { min: 6, max: 8, mod: -1 },
    { min: 9, max: 12, mod: 0 },
    { min: 13, max: 15, mod: 1 },
    { min: 16, max: 17, mod: 2 },
    { min: 18, max: 18, mod: 3 },
  ],
  // BFRPG 4e Core Rules, "Character Abilities" (docs/reference/bfrpg/02_PART_2_PLAYER_CHARACTERS.md).
  basicFantasy: [
    { min: 3, max: 3, mod: -3 },
    { min: 4, max: 5, mod: -2 },
    { min: 6, max: 8, mod: -1 },
    { min: 9, max: 12, mod: 0 },
    { min: 13, max: 15, mod: 1 },
    { min: 16, max: 17, mod: 2 },
    { min: 18, max: 18, mod: 3 },
  ],
}

/** Returns the modifier for a score, or null if the score is missing or outside the table. */
export function getAbilityModifier(
  score: number | null,
  system: ModifierSystem,
): number | null {
  if (score === null || !Number.isInteger(score)) return null
  const range = MODIFIER_TABLES[system].find((r) => score >= r.min && score <= r.max)
  return range ? range.mod : null
}

export function formatModifier(mod: number | null): string {
  if (mod === null) return ''
  return mod > 0 ? `+${mod}` : String(mod)
}
