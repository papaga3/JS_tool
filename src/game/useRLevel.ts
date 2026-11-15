import { useAdventure } from './AdventureContext'
import { rLevelFromThreat, STANDARD_R_LEVEL, type RLevel } from '../rules/une'

/** UNE R-level for new NPCs: from the running adventure's threat (user rule), Standard without one. */
export function useRLevel(): { rLevel: RLevel; reason: string } {
  const adv = useAdventure().state.current
  return adv
    ? {
        rLevel: rLevelFromThreat(adv.threat, adv.heroLevel),
        reason: `threat ${adv.threat} against your level ${adv.heroLevel} when the adventure began`,
      }
    : { rLevel: STANDARD_R_LEVEL, reason: 'no adventure running' }
}
