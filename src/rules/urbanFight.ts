import { parseDice } from './damage'
import { defaultRng, rollDie, type Rng } from './dice'
import { resolveMonster, spawnMonster, type EnemySpell, type Monster, type MonsterInstance } from './monsters'
import { parseThreatExpr, resolveThreatDice, rollThreatDice, threatValue } from './threat'
import type { ResolvedWeapon } from './weapons'
import { findClass, spellSlots } from './classes'
import { classSpellLevel, allSpells } from './spells'

/**
 * Urban fights (user tables, 2026-11-14; data in urban/fight_difficulty/ and urban/foe/, see urban/README.md).
 * A fight step rolls its **fight difficulty** (1d8 + ⌊T/2⌋, + a challenge bonus); **results above 11 use 11**
 * (user). The difficulty table says which foes appear and how many ("1d4+T Rabble AND 1 Veteran"); the foe
 * table gives their stats, some scaled by T ("T+2" HD). Foes become ordinary monsters for the combat system.
 */

export const MIN_FIGHT_DIFFICULTY = 1
/** Fight difficulty above this uses this row (user). */
export const MAX_FIGHT_DIFFICULTY = 11

/** A foe as authored in urban/foe/*.json. `hit_dice` and `attack_bonus` may use T ("T+2", "2T"). */
export type FoeEntry = {
  key: string
  name: string
  hit_dice: string | number
  armor_class: number
  attack_bonus: string | number
  damage: string
  morale: number
  skill_bonus?: number
  /** Feet per round. */
  movement: number
  /** As for monsters: absent/"auto" → rolled from HD; null/"none" → none; a code → always that. */
  treasure?: string | null
  description?: string
  /**
   * A spellcaster: the class (`class_name` in classes/) whose spell slot table and spell list it uses.
   * It casts at **the hero's level** and gets one random spell of the right level per slot (user, 2026-11-14).
   */
  caster_class?: string
  /** Icon file name in public/icons/monsters/ (no .svg), as for monsters. */
  icon?: string
  /** Token PNG path under public/assets/, as for monsters (default token otherwise). */
  token?: string
}

/** One kind of foe in a difficulty row: which foe, and how many (a number or dice, may use T). */
export type FightFoe = { foe: string; count: string | number }

/** A row of the fight difficulty table, as authored in urban/fight_difficulty/*.json. */
export type FightEntry = { key: string; min: number; max: number; foes: FightFoe[] }

export type UrbanFightData = {
  foes: ReadonlyMap<string, FoeEntry>
  /** Sorted by `min`; together they cover 1–11 exactly once. */
  fights: readonly FightEntry[]
}

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v)

/** Checks the two tables. Throws naming the entry on bad data, unknown foes, or gaps/overlaps in 1–11. */
export function resolveUrbanFightData(foes: readonly FoeEntry[], fights: readonly FightEntry[]): UrbanFightData {
  const foeMap = new Map<string, FoeEntry>()
  for (const f of foes) {
    const fail = (msg: string): never => {
      throw new Error(`urban foe "${f.key}": ${msg}`)
    }
    if (typeof f.name !== 'string' || !f.name.trim()) fail('needs a "name"')
    if (threatValue(String(f.hit_dice), 1) === null) fail(`"hit_dice" "${f.hit_dice}" must be a number or use T ("T+2", "2T")`)
    if (threatValue(String(f.attack_bonus), 1) === null) fail(`"attack_bonus" "${f.attack_bonus}" must be a number or use T`)
    if (!isInt(f.armor_class)) fail('"armor_class" must be a whole number')
    if (typeof f.damage !== 'string' || !parseDice(f.damage)) fail(`"damage" "${f.damage}" must be dice like 1d6`)
    if (!isInt(f.morale) || f.morale < 2 || f.morale > 13) fail('"morale" must be 2–13')
    if (f.skill_bonus !== undefined && !isInt(f.skill_bonus)) fail('"skill_bonus" must be a whole number')
    if (!isInt(f.movement) || f.movement < 0) fail('"movement" must be feet (a whole number)')
    if (f.caster_class !== undefined) {
      const cls = findClass(f.caster_class)
      if (!cls) fail(`"caster_class" "${f.caster_class}" isn't a class (see classes/)`)
      if (!cls!.spell_list.length || !cls!.spell_slots.length) fail(`"caster_class" "${f.caster_class}" casts no spells`)
    }
    foeMap.set(f.key, f)
  }
  const sorted = [...fights].sort((a, b) => a.min - b.min)
  let expected = MIN_FIGHT_DIFFICULTY
  for (const e of sorted) {
    const fail = (msg: string): never => {
      throw new Error(`fight difficulty "${e.key}": ${msg}`)
    }
    if (!isInt(e.min) || !isInt(e.max) || e.max < e.min) fail('"min" and "max" must be whole numbers, min ≤ max')
    if (e.min !== expected) fail(`starts at ${e.min}, but ${expected} is ${e.min > expected ? 'missing' : 'covered twice'}`)
    expected = e.max + 1
    if (!Array.isArray(e.foes) || e.foes.length === 0) fail('needs at least one foe')
    for (const x of e.foes) {
      if (!foeMap.has(x.foe)) fail(`unknown foe "${x.foe}" (see urban/foe/)`)
      const count = parseThreatExpr(String(x.count), 1)
      if (!count || (!count.dice && count.modifier < 1)) fail(`count "${x.count}" must be a number ≥ 1 or dice ("1d4+T")`)
    }
  }
  if (expected !== MAX_FIGHT_DIFFICULTY + 1)
    throw new Error(`fight difficulty table: results ${expected}–${MAX_FIGHT_DIFFICULTY} have no row`)
  return { foes: foeMap, fights: sorted }
}

/** The row used for a difficulty: above 11 → 11 (user), below 1 → 1. */
export const clampFightDifficulty = (difficulty: number): number =>
  Math.min(MAX_FIGHT_DIFFICULTY, Math.max(MIN_FIGHT_DIFFICULTY, Math.floor(difficulty)))

export function findFight(data: UrbanFightData, difficulty: number): FightEntry {
  const d = clampFightDifficulty(difficulty)
  return data.fights.find((e) => d >= e.min && d <= e.max)!
}

/** "1d4+T Rabble and 1 Veteran"; with a threat, T is filled in ("1d4+3 Rabble…"). */
export function describeFight(data: UrbanFightData, entry: FightEntry, threat?: number): string {
  return entry.foes
    .map((x) => {
      const count = threat === undefined ? String(x.count) : (resolveThreatDice(String(x.count), threat) ?? String(x.count))
      return `${count} ${data.foes.get(x.foe)!.name}`
    })
    .join(' and ')
}

/** A foe's stats at threat T, as a monster (HP = HD, at least 1; one attack option). */
export function foeMonster(foe: FoeEntry, threat: number): Monster {
  const hd = Math.max(1, threatValue(String(foe.hit_dice), threat)!)
  const ab = threatValue(String(foe.attack_bonus), threat)!
  return resolveMonster({
    key: `urban_${foe.key}`,
    name: foe.name,
    armor_class: foe.armor_class,
    hit_dice: hd,
    movement: `${foe.movement}'`,
    skill_bonus: foe.skill_bonus ?? 0,
    number_appearing: 1,
    treasure: foe.treasure,
    morale: foe.morale,
    attacks: [`1 attack ${ab >= 0 ? '+' : '-'}${Math.abs(ab)} ${foe.damage}`],
    description: foe.description?.trim() || `${foe.name}: an urban foe.`,
    icon: foe.icon,
    token: foe.token,
  })
}

/**
 * A spellcasting foe's spells: the caster class's slots at `casterLevel`, each filled with a random spell
 * of that level from the class's spell list (the same spell may come up twice, as a caster may prepare it twice).
 */
export function rollFoeSpells(className: string, casterLevel: number, rng: Rng = defaultRng): EnemySpell[] {
  const cls = findClass(className)
  if (!cls) return []
  const slots = spellSlots(cls, casterLevel)
  const byLevel = new Map<number, { key: string; name: string }[]>()
  for (const sp of allSpells()) {
    const lvl = classSpellLevel(sp, cls)
    if (lvl === null) continue
    if (!byLevel.has(lvl)) byLevel.set(lvl, [])
    byLevel.get(lvl)!.push({ key: sp.key, name: sp.name })
  }
  for (const list of byLevel.values()) list.sort((a, b) => a.name.localeCompare(b.name))
  const spells: EnemySpell[] = []
  slots.forEach((count, i) => {
    const level = i + 1
    const pool = byLevel.get(level) ?? []
    for (let n = 0; n < count && pool.length; n++) {
      const pick = pool[rollDie(pool.length, rng) - 1]
      spells.push({ key: pick.key, name: pick.name, level, used: false })
    }
  })
  return spells
}

/** Spawns one foe; a spellcaster also gets its caster level (= the hero's level) and its spells. */
export function spawnFoe(
  foe: FoeEntry,
  monster: Monster,
  heroLevel: number,
  weapons: readonly ResolvedWeapon[] = [],
  rng: Rng = defaultRng,
): MonsterInstance {
  const m = spawnMonster(monster, weapons, rng)
  if (!foe.caster_class) return m
  const casterLevel = Math.max(1, heroLevel)
  return { ...m, casterClass: foe.caster_class, casterLevel, spells: rollFoeSpells(foe.caster_class, casterLevel, rng) }
}

/** "Sleep (1), Light (1)". */
export const describeSpells = (spells: readonly EnemySpell[]): string =>
  spells.length ? spells.map((s) => `${s.name} (${s.level})`).join(', ') : 'no spells'

export type UrbanFightGroup = { foe: FoeEntry; monster: Monster; monsters: MonsterInstance[]; log: string[] }

export type UrbanFight = {
  difficulty: number
  /** The row used (after clamping to 1–11). */
  row: number
  entry: FightEntry
  groups: UrbanFightGroup[]
  log: string[]
}

/**
 * Generates an urban fight: the difficulty's row (11 above 11), each foe's count rolled (at least 1) and
 * each foe spawned at threat T (treasure rolled per foe, as for any monster; spellcasters get their spells).
 */
export function generateUrbanFight(
  data: UrbanFightData,
  difficulty: number,
  threat: number,
  /** The hero's level: spellcasting foes cast at it. */
  heroLevel: number,
  weapons: readonly ResolvedWeapon[] = [],
  rng: Rng = defaultRng,
): UrbanFight {
  const row = clampFightDifficulty(difficulty)
  const entry = findFight(data, row)
  const log = [
    `Fight difficulty ${difficulty}${row !== difficulty ? ` (uses ${row})` : ''}: ${describeFight(data, entry)} (T ${threat}).`,
  ]
  const groups = entry.foes.map((x): UrbanFightGroup => {
    const foe = data.foes.get(x.foe)!
    const monster = foeMonster(foe, threat)
    const roll = rollThreatDice(String(x.count), threat, rng)!
    const count = Math.max(1, roll.total)
    const countLog = roll.rolls.length
      ? `${x.count} (${roll.rolls.join('+')}${roll.modifier ? `${roll.modifier > 0 ? '+' : ''}${roll.modifier}` : ''}) = ${count}`
      : String(count)
    const monsters = Array.from({ length: count }, () => spawnFoe(foe, monster, heroLevel, weapons, rng))
    const loot = monsters.filter((m) => m.treasure).map((m) => m.treasure!)
    const groupLog = [`${foe.name}: ${countLog}`, `Treasure: ${loot.length ? loot.join(', ') : 'none'}`]
    if (foe.caster_class)
      for (const m of monsters) {
        const line = `Spells (${foe.caster_class} level ${m.casterLevel}): ${describeSpells(m.spells)}`
        groupLog.push(line)
        log.push(`${foe.name}: ${line}.`)
      }
    log.push(`${foe.name}: ${countLog} (HD ${monster.hitDice}, AC ${monster.armorClass}, ${monster.attacks[0].text}).`)
    return { foe, monster, monsters, log: groupLog }
  })
  return { difficulty, row, entry, groups, log }
}
