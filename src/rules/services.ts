import { getItemCatalog } from '../data/catalogRegistry'
import { findSpecialist, type HiredSpecialist } from './specialists'

/**
 * Services (from the item catalog; today items/services/*.json, user-authored).
 * - `onetime`: paid once (e.g. spell casting). Cost tiers by difficulty, e.g. { minor, major }.
 * - `continuous`: paid per day while active (e.g. ship passage). Each tier is a daily cost.
 * Buying only takes the money; the DM decides the effect.
 */
export const SERVICE_TYPES = ['onetime', 'continuous'] as const
export type ServiceType = (typeof SERVICE_TYPES)[number]

export const SERVICE_TYPE_LABELS: Record<ServiceType, string> = {
  onetime: 'One-time',
  continuous: 'Per day',
}

/** As authored: `cost` is a list of { tierName: cost in cp } objects (merged in order). */
export type ServiceEntry = {
  key: string
  name: string
  type: string
  cost: Record<string, number>[]
}

export type ServiceTier = { key: string; label: string; cost: number }

export type ServiceDefinition = {
  key: string
  name: string
  type: ServiceType
  /** In authored order; never empty. Costs in cp (per day for continuous services). */
  tiers: ServiceTier[]
}

const isServiceType = (t: string): t is ServiceType => (SERVICE_TYPES as readonly string[]).includes(t)

/** "per_day" -> "per day" */
const tierLabel = (key: string) => key.replace(/_/g, ' ')

/** Validates and normalises an authored service. Throws on bad data (unknown type, no cost). */
export function resolveService(entry: ServiceEntry): ServiceDefinition {
  if (!isServiceType(entry.type)) {
    throw new Error(`service "${entry.key}": type must be one of ${SERVICE_TYPES.join(', ')}, got "${entry.type}"`)
  }
  const tiers = (entry.cost ?? []).flatMap((group) =>
    Object.entries(group).map(([key, cost]) => {
      if (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0) {
        throw new Error(`service "${entry.key}": cost "${key}" must be a non-negative number`)
      }
      return { key, label: tierLabel(key), cost }
    }),
  )
  if (tiers.length === 0) throw new Error(`service "${entry.key}" has no cost`)
  return { key: entry.key, name: entry.name, type: entry.type, tiers }
}

export const allServices = (): readonly ServiceDefinition[] => getItemCatalog().services
export const findService = (key: string): ServiceDefinition | undefined =>
  getItemCatalog().serviceIndex.get(key)

export const findTier = (s: ServiceDefinition, tierKey: string): ServiceTier | undefined =>
  s.tiers.find((t) => t.key === tierKey)

/** A continuous service the hero is currently paying for. */
export type ActiveService = { id: string; key: string; tier: string }

/** Daily cost of an active service (0 if its data has since disappeared). */
export function activeServiceCost(a: ActiveService): number {
  const def = findService(a.key)
  return (def && findTier(def, a.tier)?.cost) ?? 0
}

/**
 * Maintenance fee: what the hero pays per day, in cp — every active continuous service plus every
 * hired specialist's wage.
 */
export function maintenanceFeeCp(
  services: readonly ActiveService[],
  specialists: readonly HiredSpecialist[],
): number {
  const fromServices = services.reduce((sum, a) => sum + activeServiceCost(a), 0)
  const fromSpecialists = specialists.reduce(
    (sum, h) => sum + (findSpecialist(h.key)?.cost_per_day ?? 0),
    0,
  )
  return fromServices + fromSpecialists
}
