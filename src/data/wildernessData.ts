import { mergeDataFiles } from '../rules/dataFiles'
import { resolveWildernessData, type FeatureTypeEntry, type FlavorEntry, type WildernessData } from '../rules/features'

/** Wilderness feature types and flavor lines (wilderness/README.md), bundled at build time. */
const DATA: WildernessData = resolveWildernessData(
  mergeDataFiles<FeatureTypeEntry>(
    import.meta.glob('../../wilderness/feature_types/*.json', { eager: true, import: 'default' }),
    'Wilderness feature types',
  ),
  mergeDataFiles<FlavorEntry>(
    import.meta.glob('../../wilderness/flavor/*.json', { eager: true, import: 'default' }),
    'Wilderness flavor',
  ),
)

export const wildernessData = (): WildernessData => DATA
