import { createContext, useContext } from 'react'
import type { RollModifier } from '../rules/rolls'
import type { FightLoss } from '../rules/challenges'
import type { HeroCombatant } from '../rules/combat'

/**
 * Actions on the hero that other parts of the app trigger but the character sheet carries out (the
 * character lives in the sheet's state). The sheet registers its handlers; it stays mounted while hidden.
 */
export type HeroActions = {
  /** Ends the day: HP back to max and spell slots readied. Returns a log line. */
  rest: () => string
  /** The hero's modifiers for a roll from rolls.json: ability (SH table), traits, best specialist. */
  rollModifiers: (rollKey: string) => RollModifier[]
  /** Applies a lost fight's HP change (left for dead / captured). Returns a log line, or null if nothing changed. */
  applyFightLoss: (outcome: FightLoss) => string | null
  /** The hero's money, in cp. */
  moneyCp: () => number
  /** Pays this many cp; false (nothing paid) if the hero can't afford it. */
  pay: (cp: number) => boolean
  /** The hero as combat sees them (HP, AC, level, Fray Die, attacks from the weapons tray). */
  combatProfile: () => HeroCombatant
  /** Sets current HP (combat damage). */
  setHp: (hp: number) => void
}

export type HeroActionsContextValue = {
  /** The sheet registers its handlers (null to unregister). */
  register: (actions: HeroActions | null) => void
  /** The registered handlers, or null if no sheet is registered. */
  current: () => HeroActions | null
}

export const HeroActionsContext = createContext<HeroActionsContextValue | null>(null)

/** Must be used inside <HeroActionsProvider>. */
export function useHeroActions(): HeroActionsContextValue {
  const value = useContext(HeroActionsContext)
  if (!value) throw new Error('useHeroActions must be used inside <HeroActionsProvider>')
  return value
}
