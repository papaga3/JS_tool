import { defaultRng, rollDice, rollDie, type DiceRoll, type Rng } from './dice'
import { shDamagePoints } from './healing'
import { describeRoll, findRoll, resolveRoll, type RollModifier, type RollResult } from './rolls'
import { hitDiceCount, rollAttackOption, type MonsterInstance, type ReadyAttack } from './monsters'
import { parseDice } from './damage'
import {
  HERO_MOVEMENT,
  SQUARE_FEET,
  cellIndex,
  cellLabel,
  checkAttack,
  gap,
  growPosition,
  isEngaged,
  moveCosts,
  pathTo,
  posOf,
  reachOf,
  reachable,
  squaresOf,
  type AttackCheck,
  type BattleMap,
  type Body,
  type CreatureSize,
  type Movement,
  type Occupancy,
  type Pos,
} from './battleMap'
import type { MapSize } from './battleMapGen'

/**
 * Scarlet Heroes combat (user rules, 2026-11-14; see CLAUDE.md "Combat").
 * - **The hero always acts first.** Other combatants act in initiative order: **1d8 + DEX mod** (monsters
 *   have no DEX: +0).
 * - **Surprise round:** the side that starts the fight gets one free round, then normal rounds.
 * - **The hero's turn:** a 30' move, one action (attack, spell, or another 30' move), and **once per turn the
 *   Fray Die**.
 * - **Attacks:** 1d20 + attack bonus vs AC (natural 20 hits, natural 1 misses). **Damage: the damage roll's
 *   total through the damage table** (1 → 0, 2–5 → 1, 6–9 → 2, 10+ → 4), for the hero **and** monsters.
 * - **Fray Die:** no modifier, always hits, damage through the table; only against enemies with **HD ≤ the
 *   hero's level**, except an **omni** Fray Die (Magic User) which can hit anyone.
 * - **0 HP:** the fight is lost and the hero is set to 1 HP (then the fight's other rules apply, e.g. capture).
 * - **Morale:** 2d6 **higher** than the enemy's morale → it flees (morale 13 never flees). Undisciplined enemies
 *   (morale < 9) check whenever an enemy dies; everyone checks once half the enemies are dead; the DM can
 *   call one at any time. **At most 2 checks per enemy: passing 2 hardens its will (it never flees).**
 * - **Battle map** (optional `field`; user design, see battleMap.ts): the hero moves 30' (6 squares), melee
 *   needs an adjacent foe, missiles need range and line of sight; the Fray Die needs the selected weapon's reach
 *   (a Magic User's hits anyone, anywhere); enemies move on their own (melee close in, shooters keep away).
 *   Without a map, moves are only logged and everyone can reach everyone (the first version).
 */

// ---------------------------------------------------------------- damage

/** A damage roll converted through the damage table (its total). */
export type DamageResult = { roll: DiceRoll; points: number; log: string }

export function rollDamage(dice: string, rng: Rng = defaultRng): DamageResult {
  const roll = rollDice(dice, rng)
  if (!roll) throw new Error(`Can't roll damage "${dice}"`)
  const points = shDamagePoints(roll.total)
  const faces = roll.rolls.join('+') + (roll.modifier ? (roll.modifier > 0 ? `+${roll.modifier}` : `${roll.modifier}`) : '')
  return { roll, points, log: `${dice} (${faces}) = ${roll.total} → ${points} damage` }
}

// ---------------------------------------------------------------- state

/** One of the hero's attacks (built by the sheet from the weapons tray). */
export type HeroAttackOption = {
  id: string
  name: string
  /** melee_attack_roll or range_attack_roll. */
  rollKey: string
  /** Everything added to the d20: stat, attack bonus, weapon, traits, effects… */
  modifiers: RollModifier[]
  /** Damage dice, e.g. "1d8+1" (class cap and enchantment already applied). */
  damage: string
  /** Range in feet for a missile or thrown attack; 0: melee (an adjacent foe). */
  rangeFt: number
}

/** What combat needs to know about the hero (a snapshot from the sheet when the fight starts). */
export type HeroCombatant = {
  name: string
  hp: number
  maxHp: number
  armorClass: number
  level: number
  /** e.g. "1d6"; null without a class. */
  frayDie: string | null
  /** Magic User: the Fray Die can hit any enemy, whatever its HD. */
  omniFray: boolean
  attacks: HeroAttackOption[]
  /** Battle map token (the class's `token`); missing in older saves → DEFAULT_HERO_TOKEN. */
  token?: string
}

export type EnemyStatus = 'active' | 'dead' | 'fled'

export type Enemy = MonsterInstance & {
  /** Its top-left square on the battle map; null without a map, or once it has fled. */
  pos: Pos | null
  initiative: number
  status: EnemyStatus
  /** Morale checks made (at most 2). */
  moraleChecks: number
  /** Passed 2 morale checks: never flees. */
  steadfast: boolean
}

export type CombatSide = 'hero' | 'enemies'
export type CombatOutcome = 'won' | 'lost'

/**
 * The hero's turn: a 30' move, one action (which may be another 30' move: `dashed`), the Fray Die once.
 * `moveUsed` counts squares (difficult terrain counts double).
 */
export type HeroTurn = { moveUsed: number; dashed: boolean; action: boolean; fray: boolean }

/** The hero's move: 30' = 6 squares (SH); the action can buy another 6. */
export const HERO_MOVE_SQUARES = HERO_MOVEMENT.feet / SQUARE_FEET

/** The battle map of a fight: terrain, the hero's square, and how it was made. Enemy squares are on each Enemy. */
export type Battlefield = {
  map: BattleMap
  /** The terrain type's key (terrain/*.json). */
  terrain: string
  size: MapSize
  /** The rolled starting distance (2d6 × 10'). */
  startFeet: number
  hero: Pos
}

/** A map ready for a fight: the field, and each enemy's square (by instance id). */
export type BattleSetup = Battlefield & { enemies: Readonly<Record<string, Pos>> }

export type CombatState = {
  hero: HeroCombatant
  enemies: Enemy[]
  /** 0 = the surprise round (if any), then 1, 2, … */
  round: number
  /** Who gets the free surprise round, if anyone. */
  surprise: CombatSide | null
  turn: HeroTurn
  /** The battle map; null: a fight without one (moves only logged). */
  field: Battlefield | null
  /** Set once half the enemies were dead (everyone has checked morale for it). */
  halfDeadChecked: boolean
  outcome: CombatOutcome | null
  /** The hero's HP when the fight started (the quick heal's cap); missing in older saves → no quick heal. */
  startHp?: number
  /** The after-fight quick heal was taken. */
  quickHealed?: boolean
  log: string[]
}

const freshTurn = (): HeroTurn => ({ moveUsed: 0, dashed: false, action: false, fray: false })

export const heroBody = (f: Battlefield): Body => ({ pos: f.hero, size: 'normal' })
/** An enemy on the map (null if it isn't on it). */
export const enemyBody = (e: Enemy): Body | null => (e.pos ? { pos: e.pos, size: e.size } : null)
const activeBodies = (s: CombatState, except?: string): Body[] =>
  livingEnemies(s)
    .filter((e) => e.id !== except)
    .map(enemyBody)
    .filter((b): b is Body => b !== null)

export const livingEnemies = (s: CombatState): Enemy[] => s.enemies.filter((e) => e.status === 'active')

/** Enemies in initiative order (highest first; ties keep their order). */
export const initiativeOrder = (enemies: readonly Enemy[]): Enemy[] =>
  [...enemies].sort((a, b) => b.initiative - a.initiative)

// ---------------------------------------------------------------- starting

export type EnemySetup = { instance: MonsterInstance; dexMod?: number }

/**
 * Starts a fight: rolls initiative for every enemy (1d8 + DEX mod), and plays the enemies' surprise round
 * at once if they started it. A hero's surprise round is the hero's first turn (round 0).
 */
export function startCombat(
  hero: HeroCombatant,
  setups: readonly EnemySetup[],
  surprise: CombatSide | null,
  rng: Rng = defaultRng,
  battle: BattleSetup | null = null,
): CombatState {
  const log: string[] = []
  const enemies: Enemy[] = setups.map(({ instance, dexMod = 0 }) => {
    const die = rollDie(8, rng)
    const initiative = die + dexMod
    log.push(`${instance.name}: initiative 1d8 (${die})${dexMod ? ` ${dexMod > 0 ? '+' : ''}${dexMod}` : ''} = ${initiative}`)
    const pos = battle?.enemies[instance.id] ?? null
    return { ...instance, pos, initiative, status: 'active', moraleChecks: 0, steadfast: false }
  })
  const field: Battlefield | null = battle
    ? { map: battle.map, terrain: battle.terrain, size: battle.size, startFeet: battle.startFeet, hero: battle.hero }
    : null
  const state: CombatState = {
    hero,
    enemies,
    round: surprise ? 0 : 1,
    surprise,
    turn: freshTurn(),
    field,
    halfDeadChecked: false,
    outcome: null,
    startHp: hero.hp,
    quickHealed: false,
    log: [
      `The fight begins${surprise === 'hero' ? ': you have a surprise round' : surprise === 'enemies' ? ': the enemies surprise you' : ''}.`,
      ...(field ? [`Battle map: ${field.map.width}×${field.map.height}, the nearest enemy ${field.startFeet}' away.`] : []),
      ...log,
    ],
  }
  return surprise === 'enemies' ? enemiesAct(state, rng) : state
}

// ---------------------------------------------------------------- the hero's turn

/** Squares the hero may still move this turn (without spending the action). */
export const moveLeft = (s: CombatState): number =>
  HERO_MOVE_SQUARES * (s.turn.dashed ? 2 : 1) - s.turn.moveUsed

/** Why the hero can't do this now, or null. `attackId`: the selected weapon (the Fray Die's reach). */
export function heroActionProblem(s: CombatState, kind: 'move' | 'action' | 'fray', attackId?: string): string | null {
  if (s.outcome) return 'The fight is over.'
  if (kind === 'fray') {
    if (s.turn.fray) return 'The Fray Die is rolled once per turn.'
    if (!s.hero.frayDie) return 'No Fray Die (choose a class).'
    if (frayTargets(s, attackId).length) return null
    return s.field && !s.hero.omniFray
      ? `No enemy in reach of your weapon that the Fray Die can hit (HD ≤ ${s.hero.level}).`
      : `No enemy the Fray Die can hit (HD ≤ ${s.hero.level}).`
  }
  if (kind === 'move') return s.turn.action && moveLeft(s) <= 0 ? 'You have moved and acted.' : null
  return s.turn.action ? 'You have already acted this turn.' : null
}

/**
 * Enemies the Fray Die can hit: HD ≤ the hero's level, and (on a map) in reach of the selected weapon (melee:
 * adjacent; missile: in range with line of sight). A Magic User's omni Fray Die hits anyone, anywhere (user).
 */
export function frayTargets(s: CombatState, attackId?: string): Enemy[] {
  if (s.hero.omniFray) return livingEnemies(s)
  const eligible = livingEnemies(s).filter((e) => hitDiceCount(e.hitDice) <= s.hero.level)
  if (!s.field) return eligible
  const attack = s.hero.attacks.find((a) => a.id === attackId) ?? s.hero.attacks[0]
  if (!attack) return []
  return eligible.filter((e) => heroReach(s, attack, e).ok)
}

/** A 30' move without a map: the free move first, then (as the action) another 30'. */
export function heroMove(s: CombatState): CombatState {
  if (heroActionProblem(s, 'move')) return s
  const second = s.turn.moveUsed >= HERO_MOVE_SQUARES
  return {
    ...s,
    turn: second
      ? { ...s.turn, action: true, dashed: true, moveUsed: 2 * HERO_MOVE_SQUARES }
      : { ...s.turn, moveUsed: HERO_MOVE_SQUARES },
    log: [...s.log, second ? "You move another 30' (your action)." : "You move 30'."],
  }
}

/** What the hero can't cross or stop on: the enemies' squares. */
function heroOccupancy(s: CombatState): Occupancy {
  const squares = squaresOf(s.field!.map, activeBodies(s))
  return { blocked: squares, occupied: squares }
}

/** Where the hero can move now: square index → its cost and whether it uses the action (a second 30'). */
export function heroMoveOptions(s: CombatState): Map<number, { cost: number; dash: boolean }> {
  const out = new Map<number, { cost: number; dash: boolean }>()
  if (!s.field || heroActionProblem(s, 'move')) return out
  const free = moveLeft(s)
  const budget = free + (s.turn.action ? 0 : HERO_MOVE_SQUARES)
  const options = reachable(s.field.map, { size: 'normal', movement: HERO_MOVEMENT }, s.field.hero, heroOccupancy(s), budget)
  for (const [i, cost] of options) if (cost > 0) out.set(i, { cost, dash: cost > free })
  return out
}

/** The hero moves to a square (within the free move, or spending the action on a second 30'). */
export function heroMoveTo(s: CombatState, to: Pos): CombatState {
  if (!s.field) return s
  const option = heroMoveOptions(s).get(cellIndex(s.field.map, to.x, to.y))
  if (!option) return s
  const turn: HeroTurn = option.dash
    ? { ...s.turn, action: true, dashed: true, moveUsed: s.turn.moveUsed + option.cost }
    : { ...s.turn, moveUsed: s.turn.moveUsed + option.cost }
  return {
    ...s,
    field: { ...s.field, hero: to },
    turn,
    log: [
      ...s.log,
      `You move to ${cellLabel(to)} (${option.cost * SQUARE_FEET}' of movement${option.dash ? ', using your action' : ''}).`,
    ],
  }
}

/** Whether the hero's attack reaches an enemy on the map, and its situational modifiers. */
function heroReach(s: CombatState, attack: HeroAttackOption, target: Enemy): AttackCheck {
  const f = s.field
  if (!f) return { ok: true, modifiers: [] }
  const body = enemyBody(target)
  if (!body) return { ok: false, reason: `${target.name} isn't on the map.` }
  const hero = heroBody(f)
  return checkAttack(f.map, hero, body, reachOf(attack.rangeFt), isEngaged(hero, activeBodies(s)))
}

/** Why the hero can't attack this enemy with this attack now, or null. */
export function heroAttackProblem(s: CombatState, attackId: string, enemyId: string): string | null {
  const problem = heroActionProblem(s, 'action')
  if (problem) return problem
  const attack = s.hero.attacks.find((a) => a.id === attackId)
  const target = s.enemies.find((e) => e.id === enemyId && e.status === 'active')
  if (!attack) return 'Choose a weapon.'
  if (!target) return 'Choose a target.'
  const check = heroReach(s, attack, target)
  return check.ok ? null : check.reason
}

/** The situational modifiers the hero's attack would get now (long range, cover, engaged), for display. */
export function heroAttackModifiers(s: CombatState, attackId: string, enemyId: string): RollModifier[] {
  const attack = s.hero.attacks.find((a) => a.id === attackId)
  const target = s.enemies.find((e) => e.id === enemyId && e.status === 'active')
  if (!attack || !target) return []
  const check = heroReach(s, attack, target)
  return check.ok ? check.modifiers : []
}

/** The hero's action is spent on something resolved elsewhere (a spell from the sheet, a stunt…). */
export function heroOtherAction(s: CombatState, what: string): CombatState {
  if (heroActionProblem(s, 'action')) return s
  return { ...s, turn: { ...s.turn, action: true }, log: [...s.log, `You ${what}.`] }
}

/** Deals damage points to an enemy; at 0 HP it dies (and morale may be checked). */
function damageEnemy(s: CombatState, enemyId: string, points: number, rng: Rng): CombatState {
  let killed = false
  const enemies = s.enemies.map((e) => {
    if (e.id !== enemyId || e.status !== 'active' || points <= 0) return e
    const hp = Math.max(0, e.hp - points)
    if (hp === 0) killed = true
    return { ...e, hp, status: hp === 0 ? ('dead' as const) : e.status }
  })
  let next: CombatState = { ...s, enemies }
  if (killed) {
    next = { ...next, log: [...next.log, `${s.enemies.find((e) => e.id === enemyId)!.name} is dead.`] }
    next = afterDeath(next, rng)
  }
  return checkOutcome(next)
}

/** The hero attacks an enemy with one of their attacks. */
export function heroAttack(s: CombatState, attackId: string, enemyId: string, rng: Rng = defaultRng): CombatState {
  if (heroActionProblem(s, 'action')) return s
  const attack = s.hero.attacks.find((a) => a.id === attackId)
  const target = s.enemies.find((e) => e.id === enemyId && e.status === 'active')
  const roll = attack ? findRoll(attack.rollKey) : undefined
  if (!attack || !target || !roll) return s
  const check = heroReach(s, attack, target)
  if (!check.ok) return s
  const modifiers = [...attack.modifiers, ...check.modifiers]
  const result: RollResult = resolveRoll({ roll, modifiers, dc: target.armorClass, rng })
  const lines = [`You attack ${target.name} with ${attack.name}: ${describeRoll(result).replace(/^[^:]+: /, '')}`]
  let next: CombatState = { ...s, turn: { ...s.turn, action: true } }
  if (result.success) {
    const dmg = rollDamage(attack.damage, rng)
    lines.push(`Damage: ${dmg.log}.`)
    next = { ...next, log: [...next.log, ...lines] }
    return damageEnemy(next, target.id, dmg.points, rng)
  }
  return { ...next, log: [...next.log, ...lines] }
}

/** The Fray Die, once per turn: no modifier, always hits, damage through the table. */
export function heroFray(s: CombatState, enemyId: string, rng: Rng = defaultRng, attackId?: string): CombatState {
  if (heroActionProblem(s, 'fray', attackId)) return s
  const target = frayTargets(s, attackId).find((e) => e.id === enemyId)
  if (!target || !s.hero.frayDie) return s
  const dmg = rollDamage(s.hero.frayDie, rng)
  const next: CombatState = {
    ...s,
    turn: { ...s.turn, fray: true },
    log: [...s.log, `Fray Die on ${target.name}: ${dmg.log}.`],
  }
  return damageEnemy(next, target.id, dmg.points, rng)
}

/** The hero gives up the fight (flees or yields): the fight is lost. */
export function heroGivesUp(s: CombatState): CombatState {
  if (s.outcome) return s
  return { ...s, outcome: 'lost', log: [...s.log, 'You break off the fight.'] }
}

/** Ends the hero's turn: the enemies act in initiative order, then a new round starts. */
export function endHeroTurn(s: CombatState, rng: Rng = defaultRng): CombatState {
  if (s.outcome) return s
  // After the hero's surprise round the enemies don't act: the normal rounds start with the hero.
  if (s.round === 0 && s.surprise === 'hero') return newRound(s)
  return enemiesAct(s, rng)
}

function newRound(s: CombatState): CombatState {
  if (s.outcome) return s
  const round = s.round + 1
  return { ...s, round, turn: freshTurn(), log: [...s.log, `— Round ${round} —`] }
}

// ---------------------------------------------------------------- the enemies' turn

/**
 * Each active enemy, in initiative order, acts. On a battle map it first moves (see `enemyMoves`). It then
 * attacks: one attack option picked at random among those that reach (Claude's default for the monster's
 * choice), or every reaching option for `attack_mode: "all"` monsters. Every strike is rolled against the
 * hero's AC; situational penalties (long range, cover, shooting while engaged) lower its attack bonus.
 */
function enemiesAct(s: CombatState, rng: Rng): CombatState {
  let state = s
  for (const enemy of initiativeOrder(s.enemies)) {
    if (state.outcome) break
    const current = state.enemies.find((e) => e.id === enemy.id)!
    if (current.status !== 'active' || current.attacks.length === 0) continue
    state = enemyMoves(state, current.id)
    state = enemyAttacks(state, current.id, rng)
  }
  return newRound(state)
}

type ReadyOption = { option: ReadyAttack; modifiers: RollModifier[] }

/** The enemy's attack options that reach the hero now, each with its situational modifiers. */
function enemyOptions(s: CombatState, e: Enemy): ReadyOption[] {
  const f = s.field
  const body = enemyBody(e)
  if (!f || !body) return e.attacks.map((option) => ({ option, modifiers: [] }))
  const hero = heroBody(f)
  const out: ReadyOption[] = []
  for (const option of e.attacks) {
    const check = checkAttack(f.map, body, hero, reachOf(option.rangeFt), gap(body, hero) <= 1)
    if (check.ok) out.push({ option, modifiers: check.modifiers })
  }
  return out
}

function enemyAttacks(s: CombatState, enemyId: string, rng: Rng): CombatState {
  const current = s.enemies.find((e) => e.id === enemyId)!
  const usable = enemyOptions(s, current)
  if (usable.length === 0) return s
  const chosen =
    current.attackMode === 'all' || usable.length === 1 ? usable : [usable[rollDie(usable.length, rng) - 1]]
  let hp = s.hero.hp
  const lines: string[] = []
  for (const { option, modifiers } of chosen) {
    const penalty = modifiers.reduce((sum, m) => sum + m.amount, 0)
    const note = modifiers.length ? ` (${modifiers.map((m) => `${m.source} ${m.amount}`).join(', ')})` : ''
    for (const strike of rollAttackOption({ ...option, bonus: option.bonus + penalty }, s.hero.armorClass, rng)) {
      if (strike.hit && strike.damage) {
        const points = shDamagePoints(strike.damage.total)
        hp = Math.max(0, hp - points)
        lines.push(`${current.name}${note}, ${strike.log.replace(/ damage$/, '')} → ${points} damage (you: ${hp} HP).`)
      } else {
        lines.push(`${current.name}${note}, ${strike.log}.`)
      }
      if (hp === 0) break
    }
    if (hp === 0) break
  }
  return checkOutcome({ ...s, hero: { ...s.hero, hp }, log: [...s.log, ...lines] })
}

const lexLess = (a: readonly number[], b: readonly number[]): boolean => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]
  return false
}

/**
 * An enemy's move on the battle map (user: automatic). **Shooters** (a ranged weapon) go to the cheapest square
 * within their move from which they can shoot, preferring not to stand next to the hero and to stay within
 * half range; **melee** enemies take the shortest path toward the hero and stop next to them. An enemy
 * already in reach doesn't move. A shooter that can't shoot from anywhere closes in like a melee enemy.
 */
function enemyMoves(s: CombatState, enemyId: string): CombatState {
  const f = s.field
  const e = s.enemies.find((x) => x.id === enemyId)!
  if (!f || !e.pos) return s
  const map = f.map
  const from = e.pos
  const hero = heroBody(f)
  const heroSquares = squaresOf(map, [hero])
  const others = squaresOf(map, activeBodies(s, e.id))
  const occ: Occupancy = { blocked: heroSquares, occupied: new Set([...others, ...heroSquares]) }
  const mover: Mover = { size: e.size, movement: e.movement }
  const budget = Math.floor(e.movement.feet / SQUARE_FEET)
  const at = (pos: Pos): Body => ({ pos, size: e.size })
  const ranged = e.attacks.filter((a) => a.rangeFt > 0)

  let dest: { pos: Pos; cost: number } | null = null
  if (ranged.length) {
    const canShoot = (pos: Pos) =>
      ranged.some((a) => checkAttack(map, at(pos), hero, reachOf(a.rangeFt), gap(at(pos), hero) <= 1).ok)
    const halfRange = (pos: Pos) => ranged.some((a) => gap(at(pos), hero) * SQUARE_FEET <= a.rangeFt / 2)
    let best: number[] | null = null
    for (const [i, cost] of reachable(map, mover, from, occ, budget)) {
      const p = posOf(map, i)
      if (!canShoot(p)) continue
      const score = [gap(at(p), hero) <= 1 ? 1 : 0, halfRange(p) ? 0 : 1, cost]
      if (!best || lexLess(score, best)) {
        best = score
        dest = { pos: p, cost }
      }
    }
  }
  if (!dest) {
    if (gap(at(from), hero) <= 1) return s
    dest = closeIn(map, mover, from, hero, occ, budget)
    if (!dest) return s
  }
  const to = dest.pos
  if (to.x === from.x && to.y === from.y) return s
  const enemies = s.enemies.map((x) => (x.id === e.id ? { ...x, pos: to } : x))
  return {
    ...s,
    enemies,
    log: [...s.log, `${e.name} moves to ${cellLabel(to)} (${dest.cost * SQUARE_FEET}' of movement).`],
  }
}

type Mover = { size: CreatureSize; movement: Movement }

/**
 * The farthest square (within `budget`) on the shortest path toward a square next to the target; when no path
 * gets next to it, the reachable square nearest to it (if that is nearer than where the mover stands).
 */
function closeIn(
  map: BattleMap,
  mover: Mover,
  from: Pos,
  target: Body,
  occ: Occupancy,
  budget: number,
): { pos: Pos; cost: number } | null {
  const all = moveCosts(map, mover, from, occ)
  const stops = reachable(map, mover, from, occ, Infinity)
  let goal: number | null = null
  for (const [i, c] of stops) {
    if (gap({ pos: posOf(map, i), size: mover.size }, target) !== 1) continue
    if (goal === null || c < stops.get(goal)!) goal = i
  }
  if (goal !== null) {
    const path = pathTo(map, all, posOf(map, goal))
    for (let k = path.length - 1; k >= 0; k--) {
      const i = path[k]
      if (all.cost[i] <= budget && stops.has(i)) return { pos: posOf(map, i), cost: all.cost[i] }
    }
    return null
  }
  let best: { pos: Pos; cost: number; d: number } | null = null
  for (const [i, c] of reachable(map, mover, from, occ, budget)) {
    const p = posOf(map, i)
    const d = gap({ pos: p, size: mover.size }, target)
    if (!best || d < best.d || (d === best.d && c < best.cost)) best = { pos: p, cost: c, d }
  }
  return best && best.d < gap({ pos: from, size: mover.size }, target) ? { pos: best.pos, cost: best.cost } : null
}

// ---------------------------------------------------------------- size

/**
 * The DM changes a creature's size during the fight (user rule). Growing to large takes the first free 2×2
 * block that includes its square; with none, the change is refused (a log line says why). Shrinking keeps
 * the block's top-left square.
 */
export function setEnemySize(s: CombatState, enemyId: string, size: CreatureSize): CombatState {
  const e = s.enemies.find((x) => x.id === enemyId)
  if (!e || e.size === size || e.status !== 'active') return s
  let pos = e.pos
  if (size === 'large' && s.field && e.pos) {
    const map = s.field.map
    const occupied = new Set([...squaresOf(map, activeBodies(s, e.id)), ...squaresOf(map, [heroBody(s.field)])])
    pos = growPosition(map, e.pos, e.movement, occupied)
    if (!pos) return { ...s, log: [...s.log, `${e.name} can't grow: no free 2×2 space around it.`] }
  }
  const enemies = s.enemies.map((x) => (x.id === enemyId ? { ...x, size, pos } : x))
  return { ...s, enemies, log: [...s.log, `${e.name} is now ${size === 'large' ? 'large (2×2)' : 'one square'}.`] }
}

// ---------------------------------------------------------------- morale

/** One morale check: 2d6 higher than morale → it flees; passing a second check hardens its will. */
function moraleCheck(e: Enemy, why: string, rng: Rng): { enemy: Enemy; log: string } {
  const a = rollDie(6, rng)
  const b = rollDie(6, rng)
  const total = a + b
  const flees = total > e.morale
  const checks = e.moraleChecks + 1
  const steadfast = !flees && checks >= 2
  const result = flees ? 'it flees!' : steadfast ? 'it holds, and its will hardens (it will never flee).' : 'it holds.'
  return {
    // A fleeing enemy runs off the battle map (user: to the edge and out of the fight).
    enemy: { ...e, moraleChecks: checks, steadfast, status: flees ? 'fled' : e.status, pos: flees ? null : e.pos },
    log: `Morale (${why}), ${e.name}: 2d6 (${a}+${b}) = ${total} vs ${e.morale}: ${result}${flees && e.pos ? ' It runs off the battlefield.' : ''}`,
  }
}

/** Whether an enemy still checks morale: active, not hardened, fewer than 2 checks. */
export const canCheckMorale = (e: Enemy): boolean => e.status === 'active' && !e.steadfast && e.moraleChecks < 2

/** Morale after a death: undisciplined enemies (morale < 9) check; everyone checks once half are dead. */
function afterDeath(s: CombatState, rng: Rng): CombatState {
  const dead = s.enemies.filter((e) => e.status === 'dead').length
  const half = !s.halfDeadChecked && dead * 2 >= s.enemies.length
  const log: string[] = []
  const enemies = s.enemies.map((e) => {
    if (!canCheckMorale(e)) return e
    const why = half ? 'half of them are dead' : e.morale < 9 ? 'an ally died' : null
    if (!why) return e
    const r = moraleCheck(e, why, rng)
    log.push(r.log)
    return r.enemy
  })
  return { ...s, enemies, halfDeadChecked: s.halfDeadChecked || half, log: [...s.log, ...log] }
}

/** The DM calls a morale check (one enemy, or every enemy that can still check). */
export function callMoraleCheck(s: CombatState, enemyId: string | null, rng: Rng = defaultRng): CombatState {
  if (s.outcome) return s
  const log: string[] = []
  const enemies = s.enemies.map((e) => {
    if ((enemyId && e.id !== enemyId) || !canCheckMorale(e)) return e
    const r = moraleCheck(e, 'called by the DM', rng)
    log.push(r.log)
    return r.enemy
  })
  return log.length ? checkOutcome({ ...s, enemies, log: [...s.log, ...log] }) : s
}

// ---------------------------------------------------------------- enemy spells

/**
 * The DM marks one of a spellcasting enemy's spells as cast (or ready again, to undo a misclick). Logged; the
 * spell's effect is resolved by the DM (spells in combat aren't automated).
 */
export function setEnemySpellUsed(s: CombatState, enemyId: string, index: number, used: boolean): CombatState {
  const enemy = s.enemies.find((e) => e.id === enemyId)
  const spell = enemy?.spells[index]
  if (!enemy || !spell || spell.used === used) return s
  const enemies = s.enemies.map((e) =>
    e.id !== enemyId ? e : { ...e, spells: e.spells.map((sp, i) => (i === index ? { ...sp, used } : sp)) },
  )
  const left = enemies.find((e) => e.id === enemyId)!.spells.filter((sp) => !sp.used).length
  const line = used
    ? `${enemy.name} casts ${spell.name} (level ${spell.level}; ${left} spell${left === 1 ? '' : 's'} left).`
    : `${enemy.name}: ${spell.name} marked as not cast.`
  return { ...s, enemies, log: [...s.log, line] }
}

// ---------------------------------------------------------------- the end

/** Won when no enemy is left fighting; lost when the hero is at 0 HP. */
function checkOutcome(s: CombatState): CombatState {
  if (s.outcome) return s
  // 0 HP (user): the fight is lost and the hero is left at 1 HP; the fight's other rules then apply.
  if (s.hero.hp <= 0)
    return {
      ...s,
      hero: { ...s.hero, hp: 1 },
      outcome: 'lost',
      log: [...s.log, 'You fall (0 HP): the fight is lost. You are left at 1 HP.'],
    }
  if (livingEnemies(s).length === 0) {
    const fled = s.enemies.filter((e) => e.status === 'fled').length
    return { ...s, outcome: 'won', log: [...s.log, `The fight is won${fled ? ` (${fled} fled)` : ''}.`] }
  }
  return s
}

/** The most HP the after-fight quick heal gives back (user). */
export const QUICK_HEAL_MAX = 2

/**
 * After a fight (won or lost), the hero may heal up to 2 HP of the damage suffered **in that fight** (user,
 * 2026-11-15): never above the HP the fight started with (old wounds aren't healed) nor above max HP.
 * 0 when the fight isn't over, the heal was taken, or nothing was lost.
 */
export function quickHealAmount(s: CombatState): number {
  if (!s.outcome || s.quickHealed || s.startHp === undefined) return 0
  const cap = Math.min(s.startHp, s.hero.maxHp)
  return Math.max(0, Math.min(QUICK_HEAL_MAX, cap - s.hero.hp))
}

/** Takes the after-fight quick heal (see `quickHealAmount`); no dice. */
export function quickHeal(s: CombatState): CombatState {
  const points = quickHealAmount(s)
  if (points <= 0) return s
  const hp = s.hero.hp + points
  return {
    ...s,
    hero: { ...s.hero, hp },
    quickHealed: true,
    log: [...s.log, `You catch your breath: +${points} HP (${hp}/${s.hero.maxHp}).`],
  }
}

/** Checks a Fray Die / damage string is rollable. */
export const isDice = (text: string | null): boolean => !!text && !!parseDice(text)
