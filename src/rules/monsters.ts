import { parseDice } from './damage'
import { rollDice, rollDie, defaultRng, type DiceRoll, type Rng } from './dice'
import { enchantedDamage, weaponAttackBonus, type ResolvedWeapon } from './weapons'
import { getItemCatalog } from '../data/catalogRegistry'
import { parseMovement, type CreatureSize, type Movement } from './battleMap'

/**
 * Scarlet Heroes monsters (user rules, 2026-11-14; see CLAUDE.md "Monsters"). A monster has:
 * armor class, **hit dice = its HP** (3+2 → 5 HP, 1-1 → 1: minimum 1), movement, a **skill bonus** (added to
 * its checks and saves), number appearing (a number or dice), treasure (an SH treasure code), morale, and
 * **attacks**. Each attack line is one option, like a skill: "2 claws +4 1d3/1d3" (two claw attacks at +4,
 * 1d3 each), "1 bite +4 1d6", or several strikes at once: "2 kicks 2 claws +10 1d6/1d6/1d6/1d6" (four attacks). **The monster picks one option per action** unless its data says it
 * uses them all (`attack_mode: "all"`). **Every attack has its own attack roll and its own damage roll.**
 * Human-like monsters attack with a **weapon**: `"weapon +2"`. When such a monster is spawned it gets a
 * random weapon from the weapon list, and its attacks use that weapon's damage and bonus.
 */

/** Scarlet Heroes treasure categories (user): the tables themselves come from the book later. */
export const TREASURE_CATEGORIES = {
  G: { name: 'NPC treasure', max: 10 },
  C: { name: 'Ruin treasure', max: 9 },
  H: { name: 'Monster hoard', max: 11 },
  M: { name: 'Money', max: 4 },
} as const
export type TreasureCategory = keyof typeof TREASURE_CATEGORIES

/**
 * What treasure a monster carries:
 * - `auto` (default): rolled when the monster is created, from its hit dice (`rollMonsterTreasure`).
 * - `none`: never carries any.
 * - `fixed`: always this code (e.g. an NPC's G-treasure set by hand).
 */
export type TreasureRule = { mode: 'auto' } | { mode: 'none' } | { mode: 'fixed'; code: string }

/** The number of hit dice, ignoring the modifier: "3+2" → 3, "½" → 0 (user: HD means hit dice here). */
export function hitDiceCount(hitDice: string): number {
  const m = /^(\d+)/.exec(hitDice.replace(/\s/g, ''))
  return m ? Number(m[1]) : 0
}

/**
 * Supreme monsters (user, 2026-11-14): HD 25+ is a final boss, and it always carries the **Endless**
 * treasure: defeating it gives the hero infinite wealth.
 */
export const SUPREME_HD = 25
export const ENDLESS_TREASURE = 'Endless'
export const isSupremeMonster = (m: Pick<Monster, 'hitDice'>): boolean => hitDiceCount(m.hitDice) >= SUPREME_HD
export const isEndlessTreasure = (code: string | null): boolean => code === ENDLESS_TREASURE

/** Highest hoard level: H11. */
export const MAX_HOARD = TREASURE_CATEGORIES.H.max
/** Monsters of HD 1–5 carry treasure 20% of the time, at most H3 (user). */
export const LOW_HD = 5
export const LOW_HD_TREASURE_CHANCE = 20
export const LOW_HD_MAX_HOARD = 3

/**
 * Chance (%) that a monster carries treasure (user: higher HD, higher chance, 20%–100%): 20% up to HD 5,
 * then rising evenly to 100% at HD 11 (Claude's curve: +13⅓% per HD, rounded).
 */
export function treasureChance(hd: number): number {
  if (hd <= LOW_HD) return LOW_HD_TREASURE_CHANCE
  if (hd >= MAX_HOARD) return 100
  return Math.round(LOW_HD_TREASURE_CHANCE + ((hd - LOW_HD) * (100 - LOW_HD_TREASURE_CHANCE)) / (MAX_HOARD - LOW_HD))
}

/**
 * The hoards a monster of this HD can carry (user): from H(HD − 3) to H(HD), within H1–H11; HD 1–5 at most
 * H3 ("low HD: H1 to H3"). HD below 1 counts as 1.
 */
export function treasureRange(hd: number): { min: number; max: number } {
  const x = Math.max(1, hd)
  const max = Math.min(MAX_HOARD, x, x <= LOW_HD ? LOW_HD_MAX_HOARD : MAX_HOARD)
  const min = Math.min(max, Math.max(1, x - 3))
  return { min, max }
}

/** Parses a treasure code such as "H3" or "G10"; null if it isn't one. */
export function parseTreasureCode(code: string): { category: TreasureCategory; level: number } | null {
  const m = /^([GCHM])(\d+)$/.exec(code.trim().toUpperCase())
  if (!m) return null
  const category = m[1] as TreasureCategory
  const level = Number(m[2])
  return level >= 1 && level <= TREASURE_CATEGORIES[category].max ? { category, level } : null
}

/**
 * A monster's HP from its hit dice (user rule): the number plus its modifier, at least 1.
 * "3+2" → 5, "1-1" → 1, "4" → 4, "½" or "1/2" → 1. Asterisks (special abilities) are ignored. Null if unreadable.
 */
export function hitDiceToHp(hitDice: string | number): number | null {
  if (typeof hitDice === 'number') return Number.isFinite(hitDice) ? Math.max(1, Math.floor(hitDice)) : null
  const text = hitDice.replace(/\*/g, '').replace(/\s/g, '')
  if (text === '½' || text === '1/2') return 1
  const m = /^(\d+)([+-]\d+)?$/.exec(text)
  if (!m) return null
  return Math.max(1, Number(m[1]) + (m[2] ? Number(m[2]) : 0))
}

/** One kind of strike within an attack option, e.g. 2 kicks. */
export type StrikeGroup = { count: number; name: string }

/** One attack option, e.g. "2 claws +4 1d3/1d3" or "2 kicks 2 claws +10 1d6/1d6/1d6/1d6". */
export type MonsterAttack = {
  /** The strikes, in order (e.g. 2 kicks, then 2 claws). */
  groups: StrikeGroup[]
  /** Total attacks this option makes in one action (4 for 2 kicks + 2 claws). */
  count: number
  /** For display, e.g. "claws" or "kicks, claws". */
  name: string
  /** Attack bonus added to each attack roll. */
  bonus: number
  /** Damage per attack, in the order of the strikes (one entry per attack). Empty for weapon attacks. */
  damage: string[]
  /** "weapon +x": the damage (and extra bonus) come from the weapon the monster is spawned with. */
  weapon: boolean
  /** The line as authored, for display. */
  text: string
}

const ATTACK_SHAPE = '"2 claws +4 1d3/1d3", "2 kicks 2 claws +10 1d6/1d6/1d6/1d6" or "weapon +2"'

/**
 * Parses an attack line: one or more `<count> <name>` groups, then `<±bonus>` (a space after the sign is
 * fine: "+ 10"), then the damage. One damage roll applies to every attack; otherwise give one per attack,
 * in order ("2 kicks 2 claws +10 1d6/1d6/1d6/1d6": four attacks). Throws with a clear message.
 */
export function parseAttack(text: string): MonsterAttack {
  // "weapon +2" (or "2 weapons +2"): hits with the weapon the monster carries.
  const w = /^\s*(?:(\d+)\s+)?weapons?\s*([+-])\s*(\d+)\s*$/i.exec(text)
  if (w) {
    const count = w[1] ? Number(w[1]) : 1
    if (count < 1) throw new Error(`attack "${text}": the count must be at least 1`)
    return {
      groups: [{ count, name: 'weapon' }],
      count,
      name: 'weapon',
      bonus: Number(w[2] + w[3]),
      damage: [],
      weapon: true,
      text: text.trim(),
    }
  }
  const m = /^\s*(.+?)\s*([+-])\s*(\d+)\s+(\S+)\s*$/.exec(text)
  if (!m) throw new Error(`attack "${text}" must look like ${ATTACK_SHAPE}`)
  const head = m[1].trim()
  const groups: StrikeGroup[] = []
  const groupRe = /(\d+)\s+([^\d]+?)(?=\s+\d|$)/gy
  let pos = 0
  for (let g = groupRe.exec(head); g; g = groupRe.exec(head)) {
    groups.push({ count: Number(g[1]), name: g[2].trim() })
    pos = groupRe.lastIndex
    while (head[pos] === ' ') pos++
    groupRe.lastIndex = pos
  }
  if (groups.length === 0 || pos !== head.length)
    throw new Error(`attack "${text}" must look like ${ATTACK_SHAPE}`)
  if (groups.some((g) => g.count < 1)) throw new Error(`attack "${text}": each count must be at least 1`)
  const count = groups.reduce((n, g) => n + g.count, 0)
  const parts = m[4].split('/')
  for (const d of parts) if (!parseDice(d)) throw new Error(`attack "${text}": "${d}" isn't a dice roll like 1d6`)
  if (parts.length !== 1 && parts.length !== count)
    throw new Error(`attack "${text}": give one damage roll, or one per attack (${count})`)
  return {
    groups,
    count,
    name: groups.map((g) => g.name).join(', '),
    bonus: Number(m[2] + m[3]),
    damage: parts.length === 1 ? Array(count).fill(parts[0]) : parts,
    weapon: false,
    text: text.trim(),
  }
}

export type AttackMode = 'choose' | 'all'

/** A monster entry as authored in monsters/*.json (see monsters/README.md). */
export type MonsterEntry = {
  key: string
  name: string
  armor_class: number
  hit_dice: string | number
  movement: string
  skill_bonus?: number
  number_appearing: string | number
  /** Absent or "auto": rolled from the hit dice; null or "none": none; a code ("H3"): always that. */
  treasure?: string | null
  morale: number
  attacks: string[]
  attack_mode?: AttackMode
  /** Special skills (e.g. "poison", "regenerates"): names for now; their rules come later. */
  special?: string[]
  /** What the monster is, in your own words (shown to the player). */
  description: string
  /** Its icon: a file name (no .svg) in public/icons/monsters/, e.g. "wolf-head". Optional. */
  icon?: string
  /** Its token (a portrait like a mini): a PNG path under public/assets/. Optional: DEFAULT_MONSTER_TOKEN otherwise. */
  token?: string
  /** Battle map size: "large" (2×2 squares) or "small" (1 square). Optional: HD > 16 → large (LARGE_HD). */
  size?: 'small' | 'large'
  /** Where it lives: terrain keys (terrain/*.json). Optional. */
  terrains?: string[]
  /** The encounter level it is met at (Wizardawn's level). Optional. */
  encounter_level?: number
  /** How often it turns up among others of its level (Wizardawn's ratio; higher = more often, ≥ 1). Optional. */
  frequency?: number
}

export type Monster = {
  key: string
  name: string
  armorClass: number
  /** As written ("3+2"), for display. */
  hitDice: string
  /** HP = hit dice (user rule). */
  hp: number
  movement: string
  skillBonus: number
  /** A fixed number ("1") or dice ("1d4"). */
  numberAppearing: string
  treasure: TreasureRule
  morale: number
  attacks: MonsterAttack[]
  /** "choose": one attack option per action (default); "all": every option each action. */
  attackMode: AttackMode
  /** Special skills, as authored (mechanics not implemented yet). */
  special: string[]
  description: string
  /** Icon file name in public/icons/monsters/ (no .svg), or null. */
  icon: string | null
  /** Token PNG path under public/assets/ (its own, or DEFAULT_MONSTER_TOKEN). */
  token: string
  /** Battle map size: "large" takes 2×2 squares. */
  size: CreatureSize
  /** Terrain keys where it lives (empty: not said). */
  terrains: string[]
  encounterLevel: number | null
  frequency: number | null
}

/** Monsters with more hit dice than this are large (2×2) on the battle map unless their data says otherwise (user). */
export const LARGE_HD = 16

/** Battle map size: the data's `size` ("small" / "large"), else HD > 16 → large (user rule). */
export const monsterSize = (hitDice: string, override?: 'small' | 'large'): CreatureSize =>
  override === 'large' ? 'large' : override === 'small' ? 'normal' : hitDiceCount(hitDice) > LARGE_HD ? 'large' : 'normal'

/** The token shown for a monster or foe with none of its own: a plain silhouette (DCSS tiles, CC0; a "temp" pack). */
export const DEFAULT_MONSTER_TOKEN = 'dcss_tiles/misc/unseen_monster.png'

/** A token path is relative to public/assets/: folders of [a-z0-9_-], ending in .png. */
export const isTokenPath = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-z0-9_-]+(\/[a-z0-9_-]+)*\.png$/i.test(v)

/** The token's URL. `base` is the app's base URL (Vite's BASE_URL, "/" by default). */
export function monsterTokenUrl(token: string | null | undefined, base: string = import.meta.env.BASE_URL): string {
  const path = isTokenPath(token) ? token : DEFAULT_MONSTER_TOKEN
  return `${base.endsWith('/') ? base : `${base}/`}assets/${path}`
}

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v)

/** Checks and normalizes a monster entry. Throws with the monster's key on bad data. */
export function resolveMonster(e: MonsterEntry): Monster {
  const fail = (msg: string): never => {
    throw new Error(`monster "${e.key}": ${msg}`)
  }
  if (typeof e.name !== 'string' || !e.name.trim()) fail('needs a "name"')
  if (typeof e.description !== 'string' || !e.description.trim()) fail('needs a "description"')
  if (!isInt(e.armor_class)) fail('"armor_class" must be a whole number')
  const hp = hitDiceToHp(e.hit_dice)
  if (hp === null) fail(`"hit_dice" "${e.hit_dice}" must look like 3, "3+2" or "1-1"`)
  if (typeof e.movement !== 'string') fail('"movement" must be text, e.g. "40\'"')
  if (e.skill_bonus !== undefined && !isInt(e.skill_bonus)) fail('"skill_bonus" must be a whole number')
  const appearing = String(e.number_appearing ?? '')
  if (!(isInt(e.number_appearing) && e.number_appearing >= 1) && !parseDice(appearing))
    fail('"number_appearing" must be a number (1) or dice ("1d4")')
  const raw = e.treasure === undefined ? 'auto' : e.treasure === null ? 'none' : String(e.treasure).trim().toLowerCase()
  const endless = raw === ENDLESS_TREASURE.toLowerCase()
  if (raw !== 'auto' && raw !== 'none' && !endless && !parseTreasureCode(raw))
    fail(
      `"treasure" "${e.treasure}" must be "auto", "none" (or null), "endless", or a code: G1–G10, C1–C9, H1–H11, M1–M4`,
    )
  const treasure: TreasureRule =
    raw === 'auto'
      ? { mode: 'auto' }
      : raw === 'none'
        ? { mode: 'none' }
        : { mode: 'fixed', code: endless ? ENDLESS_TREASURE : raw.toUpperCase() }
  if (!isInt(e.morale) || e.morale < 2 || e.morale > 13) fail('"morale" must be 2–13 (13: never flees)')
  if (!Array.isArray(e.attacks) || e.attacks.length === 0) fail('needs at least one attack')
  const attacks = e.attacks.map((a) => {
    try {
      return parseAttack(a)
    } catch (err) {
      return fail((err as Error).message)
    }
  })
  const mode = e.attack_mode ?? 'choose'
  if (mode !== 'choose' && mode !== 'all') fail('"attack_mode" must be "choose" or "all"')
  const special = e.special ?? []
  if (!Array.isArray(special) || special.some((x) => typeof x !== 'string' || !x.trim()))
    fail('"special" must be a list of non-empty texts')
  if (e.icon !== undefined && (typeof e.icon !== 'string' || !/^[a-z0-9-]+$/.test(e.icon)))
    fail('"icon" must be an icon file name like "wolf-head" (public/icons/monsters/, without .svg)')
  if (e.token !== undefined && !isTokenPath(e.token))
    fail('"token" must be a PNG path under public/assets/, like "dcss_tiles/monster/animals/wolf.png"')
  if (e.size !== undefined && e.size !== 'small' && e.size !== 'large') fail('"size" must be "small" or "large"')
  if (e.terrains !== undefined && (!Array.isArray(e.terrains) || e.terrains.some((t) => typeof t !== 'string' || !t)))
    fail('"terrains" must be a list of terrain keys (terrain/*.json)')
  if (e.encounter_level !== undefined && !(isInt(e.encounter_level) && e.encounter_level >= 0))
    fail('"encounter_level" must be a whole number ≥ 0')
  if (e.frequency !== undefined && !(isInt(e.frequency) && e.frequency >= 1)) fail('"frequency" must be a whole number ≥ 1')
  return {
    key: e.key,
    name: e.name,
    armorClass: e.armor_class,
    hitDice: String(e.hit_dice),
    hp: hp!,
    movement: e.movement,
    skillBonus: e.skill_bonus ?? 0,
    numberAppearing: appearing,
    treasure,
    morale: e.morale,
    attacks,
    attackMode: mode,
    special: special.map((x) => x.trim()),
    description: e.description.trim(),
    icon: e.icon ?? null,
    token: e.token ?? DEFAULT_MONSTER_TOKEN,
    size: monsterSize(String(e.hit_dice), e.size),
    terrains: e.terrains ?? [],
    encounterLevel: e.encounter_level ?? null,
    frequency: e.frequency ?? null,
  }
}

/** Every monster in monsters/*.json (after startup loading). */
export const allMonsters = (): readonly Monster[] => getItemCatalog().monsters
export const findMonster = (key: string): Monster | undefined => getItemCatalog().monsterIndex.get(key)

// ---------------------------------------------------------------- spawning and attacking

/** The weapon a spawned monster carries (from the weapon list), with the stats its attacks use. */
export type MonsterWeapon = {
  key: string
  name: string
  /** Damage per hit, enchantment included (e.g. "1d8+1"). */
  damage: string
  /** Added to the attack roll: the weapon's atk + enchantment. */
  bonus: number
  /** Firing range in feet for a ranged weapon (the battle map); 0: melee. */
  rangeFt: number
}

/** An attack option ready to roll: weapon attacks have their weapon's damage and bonus filled in. */
export type ReadyAttack = Omit<MonsterAttack, 'weapon'> & {
  /** The weapon used, for weapon attacks. */
  weapon: MonsterWeapon | null
  /** One name per strike, in order (e.g. kicks, kicks, claws, claws). */
  strikes: string[]
  /** Range in feet (a ranged weapon); 0: melee (natural attacks are melee). */
  rangeFt: number
}

/** A spell a spellcasting enemy has ready (one per spell slot). The DM marks it cast. */
export type EnemySpell = {
  /** Spell key (spells/*.json). */
  key: string
  name: string
  /** Spell level (the slot it fills). */
  level: number
  used: boolean
}

/** One monster in an encounter. */
export type MonsterInstance = {
  id: string
  key: string
  name: string
  hp: number
  maxHp: number
  /** As written ("3+2"): the Fray Die compares its count with the hero's level. */
  hitDice: string
  armorClass: number
  /** The random weapon it carries, if it has weapon attacks. */
  weapon: MonsterWeapon | null
  attacks: ReadyAttack[]
  /** Special skills (from the monster's data). */
  special: string[]
  description: string
  /** Icon file name in public/icons/monsters/, or null. */
  icon: string | null
  /** Token PNG path under public/assets/ (DEFAULT_MONSTER_TOKEN when it has none of its own). */
  token: string
  /** The treasure it carries (rolled when it was created), or null. */
  treasure: string | null
  /** 2–13 (13 never flees). */
  morale: number
  attackMode: AttackMode
  /** Spellcasters: the class whose spell list and slots it uses ("Magic User"); null otherwise. */
  casterClass: string | null
  /** Spellcasters: their caster level. */
  casterLevel: number | null
  /** Spellcasters: one spell per slot. */
  spells: EnemySpell[]
  /** As written ("30' Fly 60'"). */
  movementText: string
  /** How it moves on the battle map. */
  movement: Movement
  /** Battle map size (the DM may change it during a fight). */
  size: CreatureSize
}

export const usesWeapon = (m: Monster): boolean => m.attacks.some((a) => a.weapon)

export const toMonsterWeapon = (w: ResolvedWeapon): MonsterWeapon => ({
  key: w.key,
  name: w.name,
  damage: enchantedDamage(w),
  bonus: weaponAttackBonus(w),
  rangeFt: w.category === 'ranged' ? w.range : 0,
})

/** The monster's attack options with its weapon's stats applied ("weapon +2" with a +1 sword → +3, 1d8+1). */
export function readyAttacks(m: Monster, weapon: MonsterWeapon | null): ReadyAttack[] {
  return m.attacks.map((a) => {
    const strikes = a.groups.flatMap((g) => Array(g.count).fill(g.name) as string[])
    if (!a.weapon) return { ...a, weapon: null, strikes, rangeFt: 0 }
    const w = weapon ?? { key: 'unarmed', name: 'unarmed', damage: '1d2', bonus: 0, rangeFt: 0 }
    return {
      ...a,
      name: w.name,
      bonus: a.bonus + w.bonus,
      damage: Array(a.count).fill(w.damage),
      weapon: w,
      strikes: Array(a.count).fill(w.name),
      rangeFt: w.rangeFt,
    }
  })
}

/**
 * Spawns one monster: full HP, and a random weapon from `weapons` (the weapon list) if it has weapon
 * attacks. With no weapons to pick from, it fights unarmed (1d2: Claude's fallback).
 */
export function spawnMonster(
  m: Monster,
  weapons: readonly ResolvedWeapon[],
  rng: Rng = defaultRng,
  id: string = crypto.randomUUID(),
): MonsterInstance {
  const weapon = usesWeapon(m) && weapons.length ? toMonsterWeapon(weapons[rollDie(weapons.length, rng) - 1]) : null
  const { code: treasure } = rollMonsterTreasure(m, rng)
  return {
    id,
    key: m.key,
    name: m.name,
    hp: m.hp,
    maxHp: m.hp,
    hitDice: m.hitDice,
    armorClass: m.armorClass,
    weapon,
    attacks: readyAttacks(m, weapon),
    special: m.special,
    description: m.description,
    icon: m.icon,
    token: m.token,
    treasure,
    morale: m.morale,
    attackMode: m.attackMode,
    casterClass: null,
    casterLevel: null,
    spells: [],
    movementText: m.movement,
    movement: parseMovement(m.movement),
    size: m.size,
  }
}

/**
 * The treasure a monster carries, rolled when it is created (user's algorithm): with an `auto` rule, d100 ≤
 * `treasureChance(HD)` → it carries a hoard, H(min)–H(max) of `treasureRange(HD)`, uniform. A supreme monster
 * (HD 25+) always carries the Endless treasure. `fixed` and `none` rules roll nothing.
 */
export function rollMonsterTreasure(m: Monster, rng: Rng = defaultRng): { code: string | null; log: string } {
  if (m.treasure.mode === 'none') return { code: null, log: `${m.name}: no treasure` }
  if (m.treasure.mode === 'fixed') return { code: m.treasure.code, log: `${m.name}: treasure ${m.treasure.code}` }
  const hd = hitDiceCount(m.hitDice)
  if (hd >= SUPREME_HD)
    return { code: ENDLESS_TREASURE, log: `${m.name}: a supreme monster (HD ${hd}): Endless treasure` }
  const chance = treasureChance(hd)
  const roll = rollDie(100, rng)
  if (roll > chance) return { code: null, log: `${m.name}: treasure d100 = ${roll} vs ${chance}%: none` }
  const { min, max } = treasureRange(hd)
  const level = min + rollDie(max - min + 1, rng) - 1
  return { code: `H${level}`, log: `${m.name}: treasure d100 = ${roll} vs ${chance}%: H${level} (H${min}–H${max})` }
}

/** Rolls how many appear (a number or dice, at least 1). */
export function rollNumberAppearing(m: Monster, rng: Rng = defaultRng): { count: number; log: string } {
  if (/^\d+$/.test(m.numberAppearing)) {
    const count = Math.max(1, Number(m.numberAppearing))
    return { count, log: `${m.name}: ${count} appear` }
  }
  const roll = rollDice(m.numberAppearing, rng)!
  const count = Math.max(1, roll.total)
  return { count, log: `${m.name}: ${m.numberAppearing} (${roll.rolls.join('+')}) → ${count} appear` }
}

/** Spawns a group: rolls the number appearing, then spawns each one (each gets its own weapon). */
export function spawnGroup(
  m: Monster,
  weapons: readonly ResolvedWeapon[],
  rng: Rng = defaultRng,
): { monsters: MonsterInstance[]; log: string[] } {
  const { count, log } = rollNumberAppearing(m, rng)
  const monsters = Array.from({ length: count }, () => spawnMonster(m, weapons, rng))
  const armed = monsters.filter((x) => x.weapon).map((x) => x.weapon!.name)
  const loot = monsters.filter((x) => x.treasure).map((x) => x.treasure!)
  return {
    monsters,
    log: [
      log,
      ...(armed.length ? [`Weapons: ${armed.join(', ')}`] : []),
      `Treasure: ${loot.length ? loot.join(', ') : 'none'}`,
    ],
  }
}

/** One strike of an attack option: its own attack roll and, on a hit, its own damage roll. */
export type StrikeResult = {
  strike: string
  /** The d20. */
  natural: number
  total: number
  hit: boolean
  /** Natural 20 always hits, natural 1 always misses (BFRPG's rule, as for the hero). */
  critical: boolean
  fumble: boolean
  /** Rolled only on a hit. Monster damage to the hero is rolled normally (SH). */
  damage: DiceRoll | null
  log: string
}

/** Rolls every strike of an attack option against an armor class: d20 + bonus ≥ AC, then damage. */
export function rollAttackOption(attack: ReadyAttack, targetAc: number, rng: Rng = defaultRng): StrikeResult[] {
  const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`)
  return attack.damage.map((dmg, i) => {
    const strike = attack.strikes[i] ?? attack.name
    const natural = rollDie(20, rng)
    const total = natural + attack.bonus
    const critical = natural === 20
    const fumble = natural === 1
    const hit = critical || (!fumble && total >= targetAc)
    const damage = hit ? rollDice(dmg, rng) : null
    const log =
      `${strike}: d20 (${natural}) ${sign(attack.bonus)} = ${total} vs AC ${targetAc}: ` +
      (hit ? `hit${critical ? ' (natural 20)' : ''}, ${dmg} (${damage!.rolls.join('+')}) = ${damage!.total} damage` : `miss${fumble ? ' (natural 1)' : ''}`)
    return { strike, natural, total, hit, critical, fumble, damage, log }
  })
}

// ---------------------------------------------------------------- searching (293+ monsters)

/** A search entry: the monster with its HD count and the words of its name, computed once. */
type IndexedMonster = { monster: Monster; hd: number; text: string; words: string[] }

const nameWords = (text: string): string[] => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)

export type MonsterIndex = {
  /** Sorted by HD, then name. */
  all: readonly IndexedMonster[]
  /** HD count → monsters, for HD filters. */
  byHd: ReadonlyMap<number, readonly IndexedMonster[]>
}

/** Builds the search index (done once per catalog by `monsterIndex`). */
export function buildMonsterIndex(monsters: readonly Monster[]): MonsterIndex {
  const all = monsters
    .map((monster) => ({
      monster,
      hd: hitDiceCount(monster.hitDice),
      text: monster.name.toLowerCase(),
      words: nameWords(monster.name),
    }))
    .sort((a, b) => a.hd - b.hd || a.text.localeCompare(b.text))
  const byHd = new Map<number, IndexedMonster[]>()
  for (const e of all) byHd.set(e.hd, [...(byHd.get(e.hd) ?? []), e])
  return { all, byHd }
}

let cachedIndex: { source: readonly Monster[]; index: MonsterIndex } | null = null

/** The catalog's monster index, built on first use and reused while the catalog is the same. */
export function monsterIndex(): MonsterIndex {
  const source = allMonsters()
  if (cachedIndex?.source !== source) cachedIndex = { source, index: buildMonsterIndex(source) }
  return cachedIndex.index
}

export type MonsterQuery = {
  /** Every word must start a word of the name, in any order ("giant ant" finds "Ant, Giant", not "Elephant"). */
  text?: string
  /** Hit dice count range, inclusive. */
  minHd?: number | null
  maxHd?: number | null
  /** Only monsters that live in this terrain (a terrain key); null/absent: any. */
  terrain?: string | null
  /** At most this many results (default: all). */
  limit?: number
}

/** Finds monsters by name, HD and terrain, sorted by HD then name. */
export function queryMonsters(q: MonsterQuery, index: MonsterIndex = monsterIndex()): Monster[] {
  const words = nameWords(q.text ?? '')
  const min = q.minHd ?? -Infinity
  const max = q.maxHd ?? Infinity
  // An exact HD (or a narrow range) only looks at those buckets.
  const pool =
    Number.isFinite(min) && Number.isFinite(max) && max - min <= 20
      ? Array.from({ length: Math.max(0, max - min + 1) }, (_, i) => index.byHd.get(min + i) ?? []).flat()
      : index.all.filter((e) => e.hd >= min && e.hd <= max)
  const out: Monster[] = []
  for (const e of pool) {
    if (q.terrain && !e.monster.terrains.includes(q.terrain)) continue
    if (words.every((w) => e.words.some((n) => n.startsWith(w)))) out.push(e.monster)
    if (q.limit !== undefined && out.length >= q.limit) break
  }
  return out
}
