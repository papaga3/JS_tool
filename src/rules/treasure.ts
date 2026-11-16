import { defaultRng, rollDice, rollDie, type Rng } from './dice'
import { foundMagicName, MAGIC_RESULTS, rollMagicResult, type FoundMagic, type MagicResult } from './magicItems'
import { ENDLESS_TREASURE, TREASURE_CATEGORIES, type TreasureCategory } from './monsters'
import { formatMoney, parseMoney } from './money'
import {
  GRADES,
  HEAVY_ART_WEIGHT_LB,
  isGrade,
  isObjectType,
  OBJECT_TYPES,
  VALUABLE_WEIGHT_LB,
  valuableName,
  type FlavorEntry,
  type Grade,
  type ObjectType,
  type OwnedValuable,
} from './valuables'

/**
 * Treasure (DESIGN_NOTES "Treasure"): turns a treasure code into loot.
 * - Codes G1–G10, C1–C9, H1–H11, M1–M4 are troves: the user's Scarlet Heroes tables (private
 *   `ref/sh/treasure.json`) or our original placeholder (src/data/treasure/; format in its README).
 * - A trove line is coins (gp, rolled "NdM+K x mult"), a number of valuables of a grade and type (value from
 *   the Object Worth table, name from our flavor tables), or a number of Lesser / Greater magic items (or a
 *   wand). A line may have a % chance. Coins are in gp in the tables and become cp here.
 * - "C4 ×1/10" is a share of a trove (dungeons): the trove is rolled whole, then the coins are scaled and
 *   each count is scaled with random rounding (Claude's choice).
 * - "Endless" (a supreme monster) gives infinite wealth.
 * - Free text that other features produce: "valuables worth 300 gp", "object worth 2 gp (heavy)", "2 costly gems".
 *   Several parts can be joined with " + ".
 */

export type TroveLine = {
  /** % chance the line is there at all (default 100). */
  chance?: number
  /** Coins in gp: "1d6x10", "1d6+4x100", "1d6". */
  gp?: string
  /** How many (dice or a number): valuables or magic items. */
  n?: string
  grade?: Grade
  /** An object type, or two joined by "|" (one is picked for the line). */
  type?: string
  magic?: 'lesser' | 'greater' | 'wand'
}
export type Trove = { key: string; name: string; contents: TroveLine[] }
export type MagicTypeTable = { die: number; rows: { max: number; result: MagicResult }[] }
export type TreasureTablesRaw = {
  troves: Trove[]
  objectWorth: Record<string, Record<string, string>>
  magicTypes: { lesser: MagicTypeTable; greater: MagicTypeTable }
}
export type TreasureTables = {
  troves: ReadonlyMap<string, Trove>
  objectWorth: Record<Grade, Record<ObjectType, string>>
  magicTypes: { lesser: MagicTypeTable; greater: MagicTypeTable }
  /** Where the troves came from: the user's book or our placeholder. */
  origin: 'private' | 'placeholder'
}

/** "2d6+8x2000" → 2d6+8 times 2000 (gp); "1d6" → 1d6. Null if it isn't one. */
export function rollGp(text: string, rng: Rng = defaultRng): { gp: number; log: string } | null {
  const m = /^\s*([^x×]+?)\s*(?:[x×]\s*([\d,]+))?\s*$/i.exec(text)
  if (!m) return null
  const dice = /^\d+$/.test(m[1]) ? { total: Number(m[1]), rolls: [] as number[] } : rollDice(m[1], rng)
  if (!dice) return null
  const mult = m[2] ? Number(m[2].replace(/,/g, '')) : 1
  return { gp: dice.total * mult, log: `${text} (${dice.total}${mult !== 1 ? ` × ${mult}` : ''})` }
}

const rollCount = (n: string | undefined, rng: Rng): number => {
  if (!n) return 1
  if (/^\d+$/.test(n.trim())) return Number(n)
  return rollDice(n, rng)?.total ?? 0
}

/** Validates the tables (every code G1–G10, C1–C9, H1–H11, M1–M4, every grade × type). Throws on bad data. */
export function resolveTreasureTables(raw: TreasureTablesRaw, origin: TreasureTables['origin']): TreasureTables {
  const fail = (msg: string): never => {
    throw new Error(`treasure tables (${origin}): ${msg}`)
  }
  const troves = new Map<string, Trove>()
  for (const t of raw.troves ?? []) {
    if (troves.has(t.key)) fail(`trove "${t.key}" is listed twice`)
    for (const line of t.contents ?? []) {
      const where = `trove ${t.key}`
      if (line.chance !== undefined && !(line.chance > 0 && line.chance <= 100)) fail(`${where}: chance must be 1–100`)
      if (line.gp !== undefined) {
        if (!rollGp(line.gp, () => 0)) fail(`${where}: gp "${line.gp}" isn't "dice x number"`)
        continue
      }
      if (line.n !== undefined && !/^\d+$/.test(line.n) && !rollDice(line.n, () => 0)) fail(`${where}: n "${line.n}" isn't dice`)
      if (line.magic !== undefined) {
        if (!['lesser', 'greater', 'wand'].includes(line.magic)) fail(`${where}: magic must be lesser, greater or wand`)
        continue
      }
      if (!isGrade(line.grade)) fail(`${where}: grade must be one of ${GRADES.join(', ')}`)
      if (!line.type || !line.type.split('|').every(isObjectType)) fail(`${where}: type must be ${OBJECT_TYPES.join(', ')} (or two joined by |)`)
    }
    troves.set(t.key, t)
  }
  for (const [cat, { max }] of Object.entries(TREASURE_CATEGORIES))
    for (let n = 1; n <= max; n++) if (!troves.has(`${cat}${n}`)) fail(`trove ${cat}${n} is missing`)
  const objectWorth = {} as TreasureTables['objectWorth']
  for (const g of GRADES) {
    objectWorth[g] = {} as Record<ObjectType, string>
    for (const t of OBJECT_TYPES) {
      const v = raw.objectWorth?.[g]?.[t]
      if (typeof v !== 'string' || !rollGp(v, () => 0)) fail(`objectWorth.${g}.${t} must be "dice x number"`)
      objectWorth[g][t] = v as string
    }
  }
  for (const which of ['lesser', 'greater'] as const) {
    const t = raw.magicTypes?.[which]
    if (!t || !(t.die >= 2) || !Array.isArray(t.rows) || !t.rows.length) fail(`magicTypes.${which} needs a die and rows`)
    if (t.rows[t.rows.length - 1].max < t.die) fail(`magicTypes.${which}: rows must reach ${t.die}`)
    for (const r of t.rows)
      if (!(MAGIC_RESULTS as readonly string[]).includes(r.result) || (which === 'greater' && r.result === 'greater'))
        fail(`magicTypes.${which}: unknown result "${r.result}"`)
  }
  return { troves, objectWorth, magicTypes: raw.magicTypes, origin }
}

// ---------------------------------------------------------------- loot

/** What a treasure gives (no ids yet: applyLoot adds them). */
export type Loot = {
  coinsCp: number
  valuables: Omit<OwnedValuable, 'id'>[]
  magic: FoundMagic[]
  /** Infinite wealth (the Endless treasure). */
  endless: boolean
  log: string[]
}
export const emptyLoot = (): Loot => ({ coinsCp: 0, valuables: [], magic: [], endless: false, log: [] })

export const mergeLoot = (a: Loot, b: Loot): Loot => ({
  coinsCp: a.coinsCp + b.coinsCp,
  valuables: [...a.valuables, ...b.valuables],
  magic: [...a.magic, ...b.magic],
  endless: a.endless || b.endless,
  log: [...a.log, ...b.log],
})

export type TreasureContext = { tables: TreasureTables; flavor: readonly FlavorEntry[]; rng?: Rng }

const GP_TO_CP = 100

/** `count` valuables of a grade and type, each with its own worth roll and flavor name. */
export function rollValuables(count: number, grade: Grade, type: ObjectType, ctx: TreasureContext): Omit<OwnedValuable, 'id'>[] {
  const rng = ctx.rng ?? defaultRng
  return Array.from({ length: Math.max(0, count) }, () => ({
    name: valuableName(type, grade, ctx.flavor, rng),
    type,
    grade,
    valueCp: (rollGp(ctx.tables.objectWorth[grade][type], rng)?.gp ?? 0) * GP_TO_CP,
    weight: VALUABLE_WEIGHT_LB[type],
  }))
}

/** One Lesser or Greater magic item (or a wand): the SH type table, then the BFRPG item. */
export function rollMagicItem(which: 'lesser' | 'greater' | 'wand', ctx: TreasureContext): { found: FoundMagic[]; log: string } {
  const rng = ctx.rng ?? defaultRng
  if (which === 'wand') return rollMagicResult('wand', rng)
  const table = ctx.tables.magicTypes[which]
  const r = rollDie(table.die, rng)
  const result = (table.rows.find((x) => r <= x.max) ?? table.rows[table.rows.length - 1]).result
  if (result === 'greater') {
    const g = rollMagicItem('greater', ctx)
    return { found: g.found, log: `${which} d${table.die} ${r} → greater: ${g.log}` }
  }
  const m = rollMagicResult(result, rng)
  return { found: m.found, log: `${which} d${table.die} ${r} → ${m.log}` }
}

/** Scales a count by a share with random rounding (Claude's choice for "a tenth of a trove"). */
const scaleCount = (n: number, share: number, rng: Rng): number => {
  const exact = n * share
  return Math.floor(exact) + (rng() < exact - Math.floor(exact) ? 1 : 0)
}

/** Rolls a trove (e.g. "H5"), or a share of it. */
export function rollTrove(code: string, ctx: TreasureContext, share = 1): Loot {
  const rng = ctx.rng ?? defaultRng
  const trove = ctx.tables.troves.get(code)
  if (!trove) return { ...emptyLoot(), log: [`Unknown treasure "${code}".`] }
  const loot = emptyLoot()
  const parts: string[] = []
  for (const line of trove.contents) {
    if (line.chance !== undefined && line.chance < 100) {
      const r = rollDie(100, rng)
      if (r > line.chance) continue
    }
    if (line.gp !== undefined) {
      const coins = rollGp(line.gp, rng)
      const cp = Math.floor((coins?.gp ?? 0) * GP_TO_CP * share)
      loot.coinsCp += cp
      if (cp) parts.push(formatMoney(cp))
      continue
    }
    const count = scaleCount(rollCount(line.n, rng), share, rng)
    if (count <= 0) continue
    if (line.magic) {
      for (let k = 0; k < count; k++) {
        const m = rollMagicItem(line.magic, ctx)
        loot.magic.push(...m.found)
        loot.log.push(`  ${m.log}`)
      }
      continue
    }
    const types = (line.type ?? '').split('|').filter(isObjectType)
    const type = types[rollDie(types.length, rng) - 1]
    const found = rollValuables(count, line.grade as Grade, type, ctx)
    loot.valuables.push(...found)
    parts.push(`${count} ${line.grade} ${type}`)
  }
  const shareText = share < 1 ? ` (a share of ${Math.round(share * 100)} %)` : ''
  const magicText = loot.magic.length ? `, ${loot.magic.map(foundMagicName).join(', ')}` : ''
  loot.log.unshift(`${code} ${trove.name}${shareText}: ${parts.join(', ') || 'nothing much'}${magicText}.`)
  return loot
}

/** "C4 ×1/10" → C4, 0.1; "H5" → H5, 1. Null if it isn't a trove code. */
export function parseTroveRef(text: string): { code: string; category: TreasureCategory; share: number } | null {
  const m = /^\s*([GCHM])(\d{1,2})\s*(?:[x×]\s*(\d+)\s*\/\s*(\d+))?\s*$/i.exec(text)
  if (!m) return null
  const category = m[1].toUpperCase() as TreasureCategory
  const level = Number(m[2])
  if (level < 1 || level > TREASURE_CATEGORIES[category].max) return null
  const share = m[3] ? Number(m[3]) / Number(m[4]) : 1
  if (!(share > 0 && share <= 1)) return null
  return { code: `${category}${level}`, category, share }
}

/**
 * Rolls any treasure text the app produces (see the module comment), parts joined by " + ". Unknown parts are
 * kept in the log so nothing is lost.
 */
export function rollTreasureText(text: string, ctx: TreasureContext): Loot {
  let loot = emptyLoot()
  for (const part of text.split(/\s\+\s/).map((p) => p.trim()).filter(Boolean)) {
    const ref = parseTroveRef(part)
    if (ref) {
      loot = mergeLoot(loot, rollTrove(ref.code, ctx, ref.share))
      continue
    }
    if (part.toLowerCase() === ENDLESS_TREASURE.toLowerCase()) {
      loot = mergeLoot(loot, { ...emptyLoot(), endless: true, log: ['The Endless treasure: infinite wealth! You never need to pay again.'] })
      continue
    }
    const worth = /^(valuables|object) worth (.+?)( \(heavy\))?$/i.exec(part)
    const cp = worth ? parseMoney(worth[2]) : null
    if (worth && cp !== null) {
      const heavy = !!worth[3]
      const valuable: Omit<OwnedValuable, 'id'> = {
        name: worth[1].toLowerCase() === 'object' ? (heavy ? 'Heavy object of value' : 'Object of value') : 'Assorted valuables',
        type: 'art',
        grade: null,
        valueCp: cp,
        weight: heavy ? HEAVY_ART_WEIGHT_LB : VALUABLE_WEIGHT_LB.art,
      }
      loot = mergeLoot(loot, { ...emptyLoot(), valuables: [valuable], log: [`${valuable.name} worth ${formatMoney(cp)}.`] })
      continue
    }
    const objects = /^(\d+) (cheap|costly|precious|priceless) (furniture|clothing|jewelry|gem)s?$/i.exec(part)
    if (objects) {
      const [, n, grade, type] = objects
      const found = rollValuables(Number(n), grade.toLowerCase() as Grade, type.toLowerCase() as ObjectType, ctx)
      loot = mergeLoot(loot, { ...emptyLoot(), valuables: found, log: [`${n} ${grade} ${type}: ${found.map((v) => v.name).join(', ')}.`] })
      continue
    }
    loot = mergeLoot(loot, { ...emptyLoot(), log: [`Treasure "${part}" isn't something the app can roll; note it yourself.`] })
  }
  return loot
}

/** A one-line summary of the loot, for logs. */
export function describeLoot(loot: Loot): string {
  const parts = [
    loot.endless ? 'infinite wealth' : '',
    loot.coinsCp ? formatMoney(loot.coinsCp) : '',
    ...loot.valuables.map((v) => `${v.name} (${formatMoney(v.valueCp)})`),
    ...loot.magic.map(foundMagicName),
  ].filter(Boolean)
  return parts.length ? parts.join(', ') : 'nothing'
}
