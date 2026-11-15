import { defaultRng, rollDie, type Rng } from './dice'
import type { RollResult } from './rolls'

/**
 * The free dice roller (user, 2026-11-14): the player types an expression like "1d4 + 2" or "2d6 + 1d4 - 1"
 * and gets every die and bonus spelled out: "3 + 2 = 5" (each die's result, then each bonus, = total).
 */

/** Limits so a typo ("1000d1000") can't freeze the page. */
export const MAX_DICE_COUNT = 100
export const MAX_DIE_SIDES = 1000

export type DiceTerm =
  | { kind: 'dice'; sign: 1 | -1; count: number; sides: number }
  | { kind: 'flat'; sign: 1 | -1; value: number }

/** Parses "1d4 + 2", "d20", "2d6+1d4-1", "3". Spaces and case are ignored. Returns an error text if it can't. */
export function parseDiceExpression(text: string): { terms: DiceTerm[] } | { error: string } {
  const src = text.replace(/\s+/g, '').toLowerCase()
  if (!src) return { error: 'Type dice, e.g. 1d4 + 2.' }
  const parts = src.match(/[+-]?[^+-]+/g)
  if (!parts || parts.join('') !== src) return { error: `Can't read "${text.trim()}": write it like 2d6 + 1.` }
  const terms: DiceTerm[] = []
  for (const part of parts) {
    const sign: 1 | -1 = part.startsWith('-') ? -1 : 1
    const body = part.replace(/^[+-]/, '')
    const d = /^(\d*)d(\d+)$/.exec(body)
    if (d) {
      const count = d[1] ? Number(d[1]) : 1
      const sides = Number(d[2])
      if (count < 1 || count > MAX_DICE_COUNT) return { error: `"${body}": roll 1 to ${MAX_DICE_COUNT} dice.` }
      if (sides < 1 || sides > MAX_DIE_SIDES) return { error: `"${body}": a die has 1 to ${MAX_DIE_SIDES} sides.` }
      terms.push({ kind: 'dice', sign, count, sides })
    } else if (/^\d+$/.test(body)) {
      terms.push({ kind: 'flat', sign, value: Number(body) })
    } else {
      return { error: `Can't read "${body}": use dice like 2d6 or numbers.` }
    }
  }
  return { terms }
}

/** One number in the breakdown: a die's face or a bonus, with its sign. */
export type BreakdownPart = { value: number; sign: 1 | -1; die: number | null }

export type ExpressionRoll = {
  /** The expression, tidied: "1d4+2". */
  expression: string
  parts: BreakdownPart[]
  total: number
  /** "3 + 2 = 5" */
  breakdown: string
}

/** Formats parts as "3 + 2 - 1 = 4" (a leading negative is written "-1"). */
export function formatBreakdown(parts: readonly { value: number; sign: 1 | -1 }[], total: number): string {
  const body = parts
    .map((p, i) => (i === 0 ? `${p.sign < 0 ? '-' : ''}${p.value}` : `${p.sign < 0 ? '-' : '+'} ${p.value}`))
    .join(' ')
  return `${body} = ${total}`
}

/** Rolls an expression: every die separately, then the bonuses. Error text if it can't be parsed. */
export function rollDiceExpression(text: string, rng: Rng = defaultRng): ExpressionRoll | { error: string } {
  const parsed = parseDiceExpression(text)
  if ('error' in parsed) return parsed
  const parts: BreakdownPart[] = []
  for (const t of parsed.terms) {
    if (t.kind === 'dice') {
      for (let i = 0; i < t.count; i++) parts.push({ value: rollDie(t.sides, rng), sign: t.sign, die: t.sides })
    } else {
      parts.push({ value: t.value, sign: t.sign, die: null })
    }
  }
  const total = parts.reduce((sum, p) => sum + p.sign * p.value, 0)
  const expression = parsed.terms
    .map((t, i) => {
      const s = t.sign < 0 ? '-' : i === 0 ? '' : '+'
      return s + (t.kind === 'dice' ? `${t.count}d${t.sides}` : t.value)
    })
    .join('')
  return { expression, parts, total, breakdown: formatBreakdown(parts, total) }
}

/** A check in the same style: the kept dice, then each modifier, = total ("3 + 6 + 1 = 10"). */
export function checkBreakdown(r: RollResult): string {
  const kept = r.mode === 'normal' ? r.throws[0] : r.throws.find((t) => t.reduce((a, b) => a + b, 0) === r.natural)!
  const parts = [
    ...kept.map((value) => ({ value, sign: 1 as const })),
    ...r.modifiers.map((m) => ({ value: Math.abs(m.amount), sign: (m.amount < 0 ? -1 : 1) as 1 | -1 })),
  ]
  return formatBreakdown(parts, r.total)
}
