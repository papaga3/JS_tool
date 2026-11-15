import { mergeDataFiles } from '../rules/dataFiles'
import { resolveUrbanData, type RawUrbanData, type UrbanData } from '../rules/plots'
import { resolveUrbanFightData, type FightEntry, type FoeEntry, type UrbanFightData } from '../rules/urbanFight'

/**
 * Urban adventure lists (see urban/README.md), bundled at build time. Small, so loaded eagerly.
 * Vite needs each glob's options as an inline literal.
 */
const merge = (files: Record<string, unknown>, label: string) => mergeDataFiles<{ key: string }>(files, label)

const RAW: RawUrbanData = {
  locations: merge(import.meta.glob('../../urban/location/*.json', { eager: true, import: 'default' }), 'Urban locations'),
  disasters: merge(import.meta.glob('../../urban/disaster/*.json', { eager: true, import: 'default' }), 'Disasters'),
  crimeTypes: merge(import.meta.glob('../../urban/crime_type/*.json', { eager: true, import: 'default' }), 'Crime types'),
  crimeLocations: merge(
    import.meta.glob('../../urban/crime_location/*.json', { eager: true, import: 'default' }),
    'Crime locations',
  ),
  witnesses: merge(import.meta.glob('../../urban/witness/*.json', { eager: true, import: 'default' }), 'Witnesses'),
  inactionReasons: merge(
    import.meta.glob('../../urban/inaction_reason/*.json', { eager: true, import: 'default' }),
    'Inaction reasons',
  ),
  groups: merge(
    import.meta.glob('../../urban/marginalized_group/*.json', { eager: true, import: 'default' }),
    'Marginalized groups',
  ),
}

const DATA: UrbanData = resolveUrbanData(RAW)

export const urbanData = (): UrbanData => DATA

const FIGHT_DATA: UrbanFightData = resolveUrbanFightData(
  mergeDataFiles<FoeEntry>(import.meta.glob('../../urban/foe/*.json', { eager: true, import: 'default' }), 'Urban foes'),
  mergeDataFiles<FightEntry>(
    import.meta.glob('../../urban/fight_difficulty/*.json', { eager: true, import: 'default' }),
    'Fight difficulty',
  ),
)

/** The urban fight tables: difficulty → foes, and the foes' stats (urban/fight_difficulty/, urban/foe/). */
export const urbanFightData = (): UrbanFightData => FIGHT_DATA
