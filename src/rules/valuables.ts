import { defaultRng, rollDie, type Rng } from './dice'

/**
 * Valuables found as treasure (DESIGN_NOTES "Treasure"): gems, jewelry, clothing and furniture (and the odd
 * object of art from features). They are inventory items with a value and a weight, sold at a settlement
 * for 25–60 % of their value, by the hero's Charisma (user, 2026-11-16).
 */

export const GRADES = ['cheap', 'costly', 'precious', 'priceless'] as const
export type Grade = (typeof GRADES)[number]
export const isGrade = (v: unknown): v is Grade => typeof v === 'string' && (GRADES as readonly string[]).includes(v)

export const OBJECT_TYPES = ['furniture', 'clothing', 'jewelry', 'gem'] as const
export type ObjectType = (typeof OBJECT_TYPES)[number]
export const isObjectType = (v: unknown): v is ObjectType =>
  typeof v === 'string' && (OBJECT_TYPES as readonly string[]).includes(v)

/** `art`: a single object of a set value (a feature's valuable object, a gilded monster's riches). */
export type ValuableType = ObjectType | 'art'

export type OwnedValuable = {
  id: string
  name: string
  type: ValuableType
  /** Null for art objects of a set value. */
  grade: Grade | null
  /** Its worth in cp (what a fair buyer would pay in full). */
  valueCp: number
  /** Lb. */
  weight: number
}

/** Weight per piece (Claude's choice; the book gives none). A heavy art object weighs HEAVY_ART_WEIGHT_LB. */
export const VALUABLE_WEIGHT_LB: Record<ValuableType, number> = { gem: 0, jewelry: 0.1, clothing: 2, furniture: 20, art: 5 }
export const HEAVY_ART_WEIGHT_LB = 50

export const valuablesWeightLb = (list: readonly OwnedValuable[]): number =>
  Math.round(list.reduce((s, v) => s + v.weight, 0) * 100) / 100

export const valuablesValueCp = (list: readonly OwnedValuable[]): number => list.reduce((s, v) => s + v.valueCp, 0)

/**
 * Sale rate of valuables (user: 0.25 to 0.6 by Charisma). Claude: linear on the score, CHA 3 → 25 %,
 * CHA 18 → 60 % (CHA 10 → about 41 %), clamped; no score counts as 10.
 */
export const VALUABLE_SALE_MIN = 0.25
export const VALUABLE_SALE_MAX = 0.6
export function valuableSaleRate(cha: number | null): number {
  const score = Math.min(18, Math.max(3, cha ?? 10))
  return VALUABLE_SALE_MIN + ((score - 3) * (VALUABLE_SALE_MAX - VALUABLE_SALE_MIN)) / 15
}
export const valuableSalePrice = (valueCp: number, cha: number | null): number =>
  Math.floor(Math.max(0, valueCp) * valuableSaleRate(cha))

// ---------------------------------------------------------------- flavor (treasure/flavor/*.json)

/** A flavor entry (treasure/README.md): an object name, a gem or a material, by type and grade. */
export type FlavorEntry =
  | { key: string; kind: 'object'; type: Exclude<ObjectType, 'gem'>; name: string }
  | { key: string; kind: 'gem'; grade: Grade; name: string }
  | { key: string; kind: 'material'; type: Exclude<ObjectType, 'gem'>; grade: Grade; name: string }

export function resolveFlavor(e: Record<string, unknown>): FlavorEntry {
  const fail = (msg: string): never => {
    throw new Error(`treasure flavor "${String(e.key)}": ${msg}`)
  }
  if (typeof e.name !== 'string' || !e.name.trim()) fail('needs a "name"')
  const typeOk = e.type !== 'gem' && isObjectType(e.type)
  if (e.kind === 'object') {
    if (!typeOk) fail('"type" must be furniture, clothing or jewelry')
  } else if (e.kind === 'gem') {
    if (!isGrade(e.grade)) fail('"grade" must be cheap, costly, precious or priceless')
  } else if (e.kind === 'material') {
    if (!typeOk) fail('"type" must be furniture, clothing or jewelry')
    if (!isGrade(e.grade)) fail('"grade" must be cheap, costly, precious or priceless')
  } else fail('"kind" must be object, gem or material')
  return e as unknown as FlavorEntry
}

const pick = <T>(list: readonly T[], rng: Rng): T | undefined => (list.length ? list[rollDie(list.length, rng) - 1] : undefined)

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * A flavor name for one valuable (our own tables): a gem's variety; "<material> <object>" for the rest,
 * precious and priceless jewelry and furniture often set with a gem of the same grade.
 */
export function valuableName(type: ObjectType, grade: Grade, flavor: readonly FlavorEntry[], rng: Rng = defaultRng): string {
  const gem = (g: Grade) =>
    pick(flavor.filter((f) => f.kind === 'gem' && f.grade === g), rng)?.name ?? pick(flavor.filter((f) => f.kind === 'gem'), rng)?.name
  if (type === 'gem') return capitalize(gem(grade) ?? `${grade} gem`)
  const object = pick(flavor.filter((f) => f.kind === 'object' && f.type === type), rng)?.name ?? type
  const material = pick(flavor.filter((f) => f.kind === 'material' && f.type === type && f.grade === grade), rng)?.name
  let name = material ? `${material} ${object}` : object
  if (type !== 'clothing' && (grade === 'precious' || grade === 'priceless') && rollDie(2, rng) === 1) {
    const g = gem(grade)
    if (g) name += ` set with ${g}`
  }
  return capitalize(name)
}
