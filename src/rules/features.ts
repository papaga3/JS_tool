import { defaultRng, rollDie, weightedPick, type Rng } from './dice'
import { hexDistance, type Hex } from './hex'
import { FEATURE_TYPES, knownHexes, type Feature, type FeatureType, type SettlementSize, type WorldState } from './world'

/**
 * World-map features (DESIGN_NOTES "Features"): 5 types at 20 % each, then a sub-type by weight
 * (wilderness/feature_types/). Each new feature gets exterior flavor (wilderness/flavor/) that fits it
 * (tagged lines only for their sub-types). Settlements get a generated name, a mood (base heat) and, from
 * village up, a city for urban adventures. Road inns are cheap or fancy by distance to the nearest city.
 */

export type FeatureTypeEntry = {
  key: string
  type: string
  name: string
  weight: number
  explore?: boolean
  special?: 'road_inn' | 'trade_post'
  hazard_save?: string
  gems?: boolean
}

export type FeatureTypeDef = {
  key: string
  type: FeatureType
  name: string
  weight: number
  explore: boolean
  special: 'road_inn' | 'trade_post' | null
  hazardSave: string | null
  gems: boolean
}

export const FLAVOR_SETS = ['details', 'natural', 'settlement', 'content'] as const
export type FlavorSet = (typeof FLAVOR_SETS)[number]

export type FlavorEntry = { key: string; set: string; column: string; text: string; tags?: string[] }
export type FlavorLine = { key: string; set: FlavorSet; column: string; text: string; tags: string[] }

export type WildernessData = {
  featureTypes: readonly FeatureTypeDef[]
  featureTypeIndex: ReadonlyMap<string, FeatureTypeDef>
  flavor: readonly FlavorLine[]
}

export function resolveWildernessData(types: FeatureTypeEntry[], flavor: FlavorEntry[]): WildernessData {
  const featureTypes = types.map((e): FeatureTypeDef => {
    if (!(FEATURE_TYPES as readonly string[]).includes(e.type)) throw new Error(`feature type "${e.key}": unknown type "${e.type}"`)
    if (typeof e.name !== 'string' || !e.name.trim()) throw new Error(`feature type "${e.key}": needs a "name"`)
    if (typeof e.weight !== 'number' || e.weight <= 0) throw new Error(`feature type "${e.key}": "weight" must be > 0`)
    return {
      key: e.key,
      type: e.type as FeatureType,
      name: e.name,
      weight: e.weight,
      explore: e.explore === true,
      special: e.special ?? null,
      hazardSave: e.hazard_save ?? null,
      gems: e.gems === true,
    }
  })
  for (const t of FEATURE_TYPES)
    if (!featureTypes.some((f) => f.type === t)) throw new Error(`wilderness/feature_types: no sub-type of "${t}"`)
  const lines = flavor.map((e): FlavorLine => {
    if (!(FLAVOR_SETS as readonly string[]).includes(e.set)) throw new Error(`flavor "${e.key}": unknown set "${e.set}"`)
    if (typeof e.text !== 'string' || !e.text.trim()) throw new Error(`flavor "${e.key}": needs "text"`)
    return { key: e.key, set: e.set as FlavorSet, column: e.column, text: e.text, tags: e.tags ?? [] }
  })
  return { featureTypes, featureTypeIndex: new Map(featureTypes.map((f) => [f.key, f])), flavor: lines }
}

/** A random line of a set and column that fits the sub-type (untagged, or tagged with it). */
export function pickFlavor(data: WildernessData, set: FlavorSet, column: string, sub: string, rng: Rng = defaultRng): string | null {
  const pool = data.flavor.filter((l) => l.set === set && l.column === column && (!l.tags.length || l.tags.includes(sub)))
  return pool.length ? pool[Math.floor(rng() * pool.length)].text : null
}

const LOOK_COLUMNS = ['walls', 'towers', 'adornments', 'other'] as const

/** Exterior flavor for a new feature, fitting its type and sub-type. */
export function exteriorDetails(data: WildernessData, def: FeatureTypeDef, rng: Rng = defaultRng): string[] {
  const pick = (set: FlavorSet, column: string) => pickFlavor(data, set, column, def.key, rng)
  const look = () => LOOK_COLUMNS[Math.floor(rng() * LOOK_COLUMNS.length)]
  const label = (name: string, text: string | null) => (text ? `${name}: ${text}.` : null)
  let lines: (string | null)[] = []
  if (def.type === 'ruin')
    lines = [
      label('Built by', pick('details', 'builder')),
      label('For', pick('details', 'reason')),
      label('Its fall', pick('details', 'past_event')),
      label('Now', pick('details', 'current_state')),
      label('Look', pick('details', look())),
    ]
  else if (def.type === 'structure' || def.type === 'dungeon') {
    const a = look()
    let b = look()
    if (b === a) b = LOOK_COLUMNS[(LOOK_COLUMNS.indexOf(a) + 1) % LOOK_COLUMNS.length]
    lines = [
      label('Built by', pick('details', 'builder')),
      def.type === 'structure' ? label('For', pick('details', 'reason')) : label('Its past', pick('details', 'past_event')),
      label('Look', pick('details', a)),
      label('Look', pick('details', b)),
    ]
  } else if (def.type === 'natural')
    lines = [pick('natural', 'appearance'), pick('natural', 'sound_smell'), pick('natural', 'traces')].map((t) => (t ? `${t}.` : null))
  else if (def.type === 'settlement')
    lines = [label('People', pick('settlement', 'people')), label('Living by', pick('settlement', 'livelihood')), label('Notable', pick('settlement', 'sight'))]
  return lines.filter((l): l is string => !!l)
}

/** The "nothing of value" result when investigating or exploring: what is inside, fitting the feature. */
export function contentFlavor(data: WildernessData, f: Pick<Feature, 'type' | 'sub'>, rng: Rng = defaultRng): string {
  const column = f.type === 'natural' ? 'natural' : f.type === 'structure' ? 'active' : 'ruin'
  return pickFlavor(data, 'content', column, f.sub, rng) ?? 'Nothing of note.'
}

// --- Settlements ----------------------------------------------------------------------------------------

export const SETTLEMENT_MOODS = [
  { key: 'welcoming', name: 'Welcoming', baseHeat: 0 },
  { key: 'wary', name: 'Wary', baseHeat: 2 },
  { key: 'hostile', name: 'Hostile', baseHeat: 3 },
] as const
export type SettlementMood = (typeof SETTLEMENT_MOODS)[number]['key']

/** Villages and larger host urban adventures (they join the city list). */
export const hostsUrbanAdventures = (size: SettlementSize | undefined): boolean =>
  size === 'village' || size === 'town' || size === 'metropolis'

const NAME_START = ['Ash', 'Bel', 'Cor', 'Dun', 'El', 'Fen', 'Gal', 'Har', 'Ith', 'Kel', 'Lor', 'Mar', 'Nor', 'Os', 'Ral', 'Sel', 'Tor', 'Ul', 'Var', 'Wen']
const NAME_END = ['ford', 'by', 'wick', 'ham', 'stead', 'mere', 'moor', 'dale', 'holt', 'ton', 'bridge', 'well', 'gate', 'barrow', 'cliff', 'haven']

/** An original settlement name ("Kelford"), different from the names given. */
export function settlementName(taken: readonly string[], rng: Rng = defaultRng): string {
  const lower = new Set(taken.map((t) => t.trim().toLowerCase()))
  for (let tries = 0; tries < 50; tries++) {
    const name = NAME_START[Math.floor(rng() * NAME_START.length)] + NAME_END[Math.floor(rng() * NAME_END.length)]
    if (!lower.has(name.toLowerCase())) return name
  }
  return `${NAME_START[0]}${NAME_END[0]} ${rollDie(99, rng)}`
}

// --- Road inns ------------------------------------------------------------------------------------------

/** Rest costs: cheap 2 sp, fancy 1 gp (cp; user). An inn rest is a full rest and includes food. */
export const INN_COST_CP = { cheap: 20, fancy: 100 } as const

/** P(cheap) = 30 % + 5 % per hex from the nearest city, at most 95 % (user approved). */
export const cheapInnChance = (distanceToCity: number | null): number =>
  distanceToCity === null ? 0.95 : Math.min(0.95, 0.3 + 0.05 * Math.max(0, distanceToCity))

/** Hex distance to the nearest settlement that hosts urban adventures, or null if none is known. */
export function distanceToNearestCity(world: WorldState, h: Hex): number | null {
  let best: number | null = null
  for (const k of knownHexes(world)) {
    if (k.data.f?.type !== 'settlement' || !hostsUrbanAdventures(k.data.f.size)) continue
    const d = hexDistance(k.hex, h)
    if (best === null || d < best) best = d
  }
  return best
}

// --- Rolling a feature ----------------------------------------------------------------------------------

export type NewFeature = {
  feature: Feature
  def: FeatureTypeDef
  /** Settlements: the mood (sets the city's base heat). */
  mood: (typeof SETTLEMENT_MOODS)[number] | null
  log: string
}

/** Rolls a new feature for hex `h`: type (20 % each, or `type`), sub-type by weight, flavor, name. */
export function rollFeature(
  data: WildernessData,
  world: WorldState,
  h: Hex,
  options: { type?: FeatureType; takenNames?: readonly string[] } = {},
  rng: Rng = defaultRng,
): NewFeature {
  const type = options.type ?? FEATURE_TYPES[rollDie(FEATURE_TYPES.length, rng) - 1]
  const def = weightedPick(
    data.featureTypes.filter((d) => d.type === type).map((d) => ({ item: d, weight: d.weight })),
    rng,
  )!
  const details = exteriorDetails(data, def, rng)
  let mood: NewFeature['mood'] = null
  const feature: Feature = { type, sub: def.key, name: def.name, details }
  if (type === 'settlement') {
    mood = SETTLEMENT_MOODS[rollDie(SETTLEMENT_MOODS.length, rng) - 1]
    feature.size = def.key as SettlementSize
    feature.name = settlementName(options.takenNames ?? [], rng)
    feature.details = [...details, `Mood toward strangers: ${mood.name}.`]
  }
  if (def.special === 'road_inn') {
    const chance = cheapInnChance(distanceToNearestCity(world, h))
    feature.inn = rng() < chance ? 'cheap' : 'fancy'
    feature.name = feature.inn === 'cheap' ? 'Cheap road inn' : 'Fancy road inn'
  }
  const what = type === 'settlement' ? `${def.name.toLowerCase()} of ${feature.name}` : feature.name.toLowerCase()
  return { feature, def, mood, log: `You discover a ${what}.` }
}

export const featureDef = (data: WildernessData, f: Pick<Feature, 'sub'>): FeatureTypeDef | undefined =>
  data.featureTypeIndex.get(f.sub)
