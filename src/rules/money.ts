import currencyData from '../../items/currency.json'

// Money is stored internally as a whole number of copper pieces (cp).
// Conversion rates and which coins are shown/entered come from items/currency.json.

export type Currency = {
  key: string
  name: string
  value_in_cp: number
  /** Shown when displaying the player's money (pp is not). */
  display: boolean
  /** Offered when adding/removing money. */
  input: boolean
}

/** All coins, largest first. */
export const CURRENCIES: readonly Currency[] = [...currencyData.currencies].sort(
  (a, b) => b.value_in_cp - a.value_in_cp,
)
export const DISPLAY_CURRENCIES = CURRENCIES.filter((c) => c.display)
export const INPUT_CURRENCIES = CURRENCIES.filter((c) => c.input)

/** Coin counts keyed by currency key, e.g. { gp: 3, sp: 2, cp: 5 }. */
export type CoinAmounts = Record<string, number>

/** Converts coin counts to cp. Unknown keys are ignored. */
export function toCopper(amounts: CoinAmounts): number {
  return CURRENCIES.reduce((sum, c) => sum + (amounts[c.key] ?? 0) * c.value_in_cp, 0)
}

/** Splits a cp total into the given coins, largest first (default: the displayed coins). */
export function splitCopper(
  totalCp: number,
  coins: readonly Currency[] = DISPLAY_CURRENCIES,
): CoinAmounts {
  let remaining = totalCp
  const result: CoinAmounts = {}
  for (const c of coins) {
    result[c.key] = Math.floor(remaining / c.value_in_cp)
    remaining -= result[c.key] * c.value_in_cp
  }
  return result
}

/** "1 gp 2 sp 5 cp"; zero-count coins are omitted, and an empty purse reads "0 cp". */
export function formatMoney(totalCp: number): string {
  const parts = DISPLAY_CURRENCIES.map((c) => ({ c, n: splitCopper(totalCp)[c.key] }))
    .filter(({ n }) => n > 0)
    .map(({ c, n }) => `${n} ${c.key}`)
  const smallest = DISPLAY_CURRENCIES[DISPLAY_CURRENCIES.length - 1]
  return parts.length ? parts.join(' ') : `0 ${smallest.key}`
}

/** Parses one typed coin count: '' -> 0, otherwise a non-negative whole number, else null. */
export function parseCoinCount(raw: string): number | null {
  const trimmed = raw.trim()
  if (trimmed === '') return 0
  if (!/^\d+$/.test(trimmed)) return null
  return Number(trimmed)
}

export type MoneyOperation = 'add' | 'remove'
export type MoneyResult = { ok: true; moneyCp: number } | { ok: false; error: string }

/** Adds or removes a typed combination of coins (raw strings keyed by currency key). */
export function applyMoneyChange(
  currentCp: number,
  operation: MoneyOperation,
  rawAmounts: Record<string, string>,
): MoneyResult {
  const amounts: CoinAmounts = {}
  for (const [key, raw] of Object.entries(rawAmounts)) {
    const n = parseCoinCount(raw)
    if (n === null) return { ok: false, error: 'Coin amounts must be whole numbers of 0 or more.' }
    amounts[key] = n
  }
  const deltaCp = toCopper(amounts)
  if (deltaCp <= 0) return { ok: false, error: 'Enter an amount greater than 0.' }
  if (operation === 'remove' && deltaCp > currentCp) {
    return { ok: false, error: `Not enough money (you have ${formatMoney(currentCp)}).` }
  }
  return { ok: true, moneyCp: operation === 'add' ? currentCp + deltaCp : currentCp - deltaCp }
}

/**
 * Parses money written as `formatMoney` writes it ("3 gp 2 sp 5 cp", any coin of currency.json, case ignored).
 * Null if the text holds no amount or anything else.
 */
export function parseMoney(text: string): number | null {
  const parts = text.trim().toLowerCase().split(/\s+/)
  if (parts.length < 2 || parts.length % 2) return null
  let cp = 0
  for (let i = 0; i < parts.length; i += 2) {
    const coin = CURRENCIES.find((c) => c.key === parts[i + 1])
    if (!coin || !/^\d+$/.test(parts[i])) return null
    cp += Number(parts[i]) * coin.value_in_cp
  }
  return cp
}

/**
 * Endless treasure (user, 2026-11-16): a hero with infinite wealth pays nothing. The purse after paying
 * `cost` cp, or null if the hero can't afford it.
 */
export function spendMoney(hero: { moneyCp: number; endlessWealth?: boolean }, cost: number): number | null {
  if (hero.endlessWealth) return hero.moneyCp
  return cost > hero.moneyCp ? null : hero.moneyCp - cost
}

/** Coin weight (house rule): 50 coins of any kind weigh 1 lb. */
export const COINS_PER_LB = 50

/**
 * Number of coins in the purse. Money is stored as one cp total, so the coins are the displayed
 * breakdown (fewest gp/sp/cp coins), e.g. 4811 cp = 48 gp 1 sp 1 cp = 50 coins.
 */
export function coinCount(totalCp: number): number {
  return Object.values(splitCopper(totalCp)).reduce((sum, n) => sum + n, 0)
}

/**
 * Weight of the purse in whole lb: every full 50 coins = 1 lb, rounded down for simple math
 * (user decision). 49 coins = 0 lb, 50 = 1 lb, 99 = 1 lb, 100 = 2 lb.
 */
export function coinWeightLb(totalCp: number): number {
  return Math.floor(coinCount(totalCp) / COINS_PER_LB)
}
