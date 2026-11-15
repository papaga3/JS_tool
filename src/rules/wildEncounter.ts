import { defaultRng, rollDice, rollDie, weightedPick, type Rng } from './dice'
import { shDamagePoints } from './healing'
import {
  allMonsters,
  hitDiceCount,
  rollMonsterTreasure,
  rollNumberAppearing,
  spawnMonster,
  treasureRange,
  type Monster,
  type MonsterInstance,
} from './monsters'
import { describeRoll, findRoll, resolveRoll, type RollModifier } from './rolls'
import { findTerrain, monsterTerrainKey } from './terrains'
import { allWeapons } from './weapons'

/**
 * Wilderness encounters (DESIGN_NOTES "Entering a hex", "Wilderness encounter distance"):
 * - Monsters that live in the hex's terrain (Wizardawn data), **HD ≤ T + 3**, weighted by frequency;
 *   how many: their number appearing.
 * - Distance: 1d2 → 2d6 × 50' or 2d6 × 10'. Beyond 120' (the largest battle map) an **approach phase** runs
 *   first: each round the hero closes in, holds and shoots, or tries to slip away (stealth); the monsters
 *   close in at their speed. At 120' or less the battle map opens.
 * - Treasure: after winning, 1d8: on a 1 the monsters' listed hoard; otherwise none. Ruin / structure
 *   "encounter + H2/H5" results carry that hoard instead (guaranteed).
 */

export const ENCOUNTER_HD_BONUS = 3
export const APPROACH_MAX_FT = 120
/** Hero's feet per round when closing in: a move plus a second move as the action. */
export const HERO_CLOSE_FT = 60
const DEFAULT_MONSTER_FT = 30

/** Monsters that can be met in a terrain at threat T. */
export function encounterCandidates(terrainKey: string, threat: number): Monster[] {
  const t = findTerrain(terrainKey)
  const key = t ? monsterTerrainKey(t) : terrainKey
  const maxHd = Math.max(1, threat) + ENCOUNTER_HD_BONUS
  return allMonsters().filter((m) => m.terrains.includes(key) && hitDiceCount(m.hitDice) <= maxHd)
}

/** Can this monster carry hoard H`level` (existing rule: H(HD−3)…H(HD), HD 1–5 at most H3)? */
const canCarry = (m: Monster, level: number): boolean => {
  const r = treasureRange(hitDiceCount(m.hitDice))
  return level >= r.min && level <= r.max
}
const maxHoard = (m: Monster): number => treasureRange(hitDiceCount(m.hitDice)).max

export type EncounterGroup = {
  monster: Monster
  monsters: MonsterInstance[]
  /** Number appearing and weapons. */
  log: string[]
  /** A fixed hoard for this encounter (ruins / structures), e.g. "H2"; null: the 1d8 rule. */
  hoard: string | null
}

/**
 * Rolls an encounter for a hex. With `hoard` (2 or 5: ruin results), only monsters that can carry it are
 * picked; if none can, the hoard drops to the best an eligible monster can carry (user). Monster treasure
 * isn't rolled here (wilderness rule). Null if nothing lives here at this threat.
 */
export function rollEncounter(
  terrainKey: string,
  threat: number,
  rng: Rng = defaultRng,
  hoard?: number,
): EncounterGroup | null {
  let pool = encounterCandidates(terrainKey, threat)
  let hoardLevel: number | null = null
  if (hoard !== undefined && pool.length) {
    const fits = pool.filter((m) => canCarry(m, hoard))
    if (fits.length) {
      pool = fits
      hoardLevel = hoard
    } else {
      const best = Math.max(...pool.map(maxHoard))
      pool = pool.filter((m) => maxHoard(m) === best)
      hoardLevel = Math.min(hoard, best)
    }
  }
  const monster = weightedPick(
    pool.map((m) => ({ item: m, weight: m.frequency ?? 1 })),
    rng,
  )
  if (!monster) return null
  const { count, log } = rollNumberAppearing(monster, rng)
  const monsters = Array.from({ length: count }, () => ({ ...spawnMonster(monster, allWeapons(), rng), treasure: null }))
  const armed = monsters.filter((x) => x.weapon).map((x) => x.weapon!.name)
  return {
    monster,
    monsters,
    log: [log, ...(armed.length ? [`Weapons: ${armed.join(', ')}`] : [])],
    hoard: hoardLevel === null ? null : `H${hoardLevel}`,
  }
}

export type EncounterDistance = { feet: number; log: string }

/** 1d2: 1 → 2d6 × 50', 2 → 2d6 × 10' (user). */
export function rollEncounterDistance(rng: Rng = defaultRng): EncounterDistance {
  const which = rollDie(2, rng)
  const a = rollDie(6, rng)
  const b = rollDie(6, rng)
  const mult = which === 1 ? 50 : 10
  const feet = (a + b) * mult
  return { feet, log: `Distance: 1d2 (${which}) → 2d6 (${a}+${b}) × ${mult}' = ${feet}'.` }
}

/** The treasure of defeated wilderness monsters: their fixed hoard, or 1d8 = 1 → their listed hoard. */
export function wildernessTreasure(group: Pick<EncounterGroup, 'monster' | 'hoard'>, rng: Rng = defaultRng): { code: string | null; log: string } {
  if (group.hoard) return { code: group.hoard, log: `Their hoard: ${group.hoard}.` }
  const r = rollDie(8, rng)
  if (r !== 1) return { code: null, log: `Treasure: 1d8 (${r}) → none.` }
  const t = rollMonsterTreasure(group.monster, rng)
  return { code: t.code, log: `Treasure: 1d8 (1) → ${t.log}` }
}

// --- Approach phase ---------------------------------------------------------------------------------

export type ApproachState = {
  distanceFt: number
  round: number
  monsters: MonsterInstance[]
  log: string[]
  /** 'fight': within 120', open the battle map; 'escaped': the hero slipped away; 'won': all fell. */
  outcome: 'approach' | 'fight' | 'escaped' | 'won'
}

export type ApproachChoice =
  | { kind: 'close' }
  | { kind: 'shoot'; attack: { name: string; rollKey: string; modifiers: readonly RollModifier[]; damage: string; rangeFt: number } }
  | { kind: 'slip'; stealthMods: readonly RollModifier[]; dc: number }

export const startApproach = (monsters: MonsterInstance[], distanceFt: number): ApproachState => ({
  distanceFt,
  round: 0,
  monsters,
  log: [],
  outcome: distanceFt <= APPROACH_MAX_FT ? 'fight' : 'approach',
})

/** The pace the group closes at: its fastest member's speed. */
const monsterPace = (ms: readonly MonsterInstance[]): number =>
  Math.max(DEFAULT_MONSTER_FT, ...ms.map((m) => m.movement.feet))

/** One round of the approach: the hero's choice, then the monsters close in. */
export function approachRound(s: ApproachState, choice: ApproachChoice, rng: Rng = defaultRng): ApproachState {
  if (s.outcome !== 'approach') return s
  const log: string[] = []
  let distance = s.distanceFt
  let monsters = s.monsters
  if (choice.kind === 'slip') {
    const stealth = findRoll('stealth_roll')!
    const r = resolveRoll({ roll: stealth, modifiers: choice.stealthMods, dc: choice.dc, rng })
    log.push(`Slip away: ${describeRoll(r)}.`)
    if (r.success) return { ...s, round: s.round + 1, log: [...s.log, ...log, 'You slip away unseen.'], outcome: 'escaped' }
  } else if (choice.kind === 'close') {
    distance -= HERO_CLOSE_FT
    log.push(`You close in ${HERO_CLOSE_FT}'.`)
  } else {
    const a = choice.attack
    const target = monsters.find((m) => m.hp > 0)
    if (!target) return s
    if (a.rangeFt < distance) {
      log.push(`${a.name} can't reach ${distance}' (range ${a.rangeFt}').`)
    } else {
      const roll = findRoll(a.rollKey)!
      const r = resolveRoll({ roll, modifiers: a.modifiers, dc: target.armorClass, rng })
      log.push(`${a.name} at ${target.name}: ${describeRoll(r)}.`)
      if (r.success) {
        const dmg = rollDice(a.damage, rng)
        const points = shDamagePoints(dmg?.total ?? 0)
        const hp = Math.max(0, target.hp - points)
        log.push(`Damage ${a.damage} (${dmg?.total ?? 0}) → ${points}: ${target.name} ${hp > 0 ? `HP ${hp}` : 'falls'}.`)
        monsters = monsters.map((m) => (m.id === target.id ? { ...m, hp } : m)).filter((m) => m.hp > 0)
      }
    }
  }
  if (!monsters.length) return { ...s, round: s.round + 1, monsters, distanceFt: distance, log: [...s.log, ...log, 'They are all down.'], outcome: 'won' }
  const pace = monsterPace(monsters)
  distance = Math.max(10, distance - pace)
  log.push(`They close in ${pace}': ${distance}' away.`)
  return {
    ...s,
    round: s.round + 1,
    monsters,
    distanceFt: distance,
    log: [...s.log, ...log],
    outcome: distance <= APPROACH_MAX_FT ? 'fight' : 'approach',
  }
}
