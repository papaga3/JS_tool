import { getItemCatalog } from '../data/catalogRegistry'

/**
 * Food for world-map travel (items/food/*.json; DESIGN_NOTES "Food"). 1 day in the wilderness uses 1 day of
 * food; none in a town or at an inn. The hero carries food as counts per item.
 */

export type FoodEntry = { key: string; name: string; cost: number; weight: number; days?: number }
export type FoodItem = { key: string; name: string; cost: number; weight: number; days: number }

/** The food foraging, hunting and fishing give. */
export const FORAGED_FOOD_KEY = 'food_ration'

export function resolveFood(e: FoodEntry): FoodItem {
  const fail = (msg: string): never => {
    throw new Error(`food "${e.key}": ${msg}`)
  }
  if (typeof e.name !== 'string' || !e.name.trim()) fail('needs a "name"')
  if (!Number.isInteger(e.cost) || e.cost < 0) fail('"cost" must be a whole number of cp ≥ 0')
  if (typeof e.weight !== 'number' || e.weight < 0) fail('"weight" must be a number ≥ 0')
  const days = e.days ?? 1
  if (!Number.isInteger(days) || days < 1) fail('"days" must be a whole number ≥ 1')
  return { key: e.key, name: e.name.trim(), cost: e.cost, weight: e.weight, days }
}

export const allFood = (): readonly FoodItem[] => getItemCatalog().food
export const findFood = (key: string): FoodItem | undefined => getItemCatalog().foodIndex.get(key)

/** Food carried: how many of each item. */
export type OwnedFood = { key: string; count: number }

/** Days of food carried (unknown items count 1 day each). */
export const foodDays = (owned: readonly OwnedFood[]): number =>
  owned.reduce((sum, f) => sum + Math.max(0, f.count) * (findFood(f.key)?.days ?? 1), 0)

export const foodWeightLb = (owned: readonly OwnedFood[]): number =>
  owned.reduce((sum, f) => sum + Math.max(0, f.count) * (findFood(f.key)?.weight ?? 0), 0)

/** Adds `count` items of `key`. */
export function addFood(owned: readonly OwnedFood[], key: string, count: number): OwnedFood[] {
  if (count <= 0) return [...owned]
  const has = owned.some((f) => f.key === key)
  return has
    ? owned.map((f) => (f.key === key ? { ...f, count: f.count + count } : f))
    : [...owned, { key, count }]
}

/**
 * Eats `days` days of food, smallest items first (whole items only). Returns the food left and the days
 * actually eaten (fewer when food runs out).
 */
export function eatFood(owned: readonly OwnedFood[], days: number): { owned: OwnedFood[]; eaten: number } {
  let need = Math.max(0, Math.floor(days))
  let eaten = 0
  const items = [...owned].sort((a, b) => (findFood(a.key)?.days ?? 1) - (findFood(b.key)?.days ?? 1))
  const left = new Map(owned.map((f) => [f.key, f.count]))
  for (const f of items) {
    const per = findFood(f.key)?.days ?? 1
    while (need > 0 && (left.get(f.key) ?? 0) > 0) {
      left.set(f.key, (left.get(f.key) ?? 0) - 1)
      need -= per
      eaten += per
    }
  }
  return {
    owned: owned.map((f) => ({ ...f, count: left.get(f.key) ?? 0 })).filter((f) => f.count > 0),
    eaten: Math.min(eaten, Math.max(0, Math.floor(days))),
  }
}

/** Removes `days` days of food (events: vermin, spoilage). Same as eating. */
export const loseFood = eatFood
