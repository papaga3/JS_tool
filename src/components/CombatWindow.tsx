import ItemIcon from './ItemIcon'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useHeroActions } from '../game/HeroActionsContext'
import {
  HERO_MOVE_SQUARES,
  callMoraleCheck,
  canCheckMorale,
  endHeroTurn,
  frayTargets,
  heroActionProblem,
  heroAttack,
  heroAttackModifiers,
  heroAttackProblem,
  heroFray,
  heroGivesUp,
  heroMove,
  heroMoveOptions,
  heroMoveTo,
  heroOtherAction,
  initiativeOrder,
  livingEnemies,
  moveLeft,
  quickHeal,
  quickHealAmount,
  setEnemySize,
  setEnemySpellUsed,
  startCombat,
  type BattleSetup,
  type CombatOutcome,
  type CombatSide,
  type CombatState,
  type Enemy,
} from '../rules/combat'
import {
  SQUARE_FEET,
  TERRAINS,
  TERRAIN_INFO,
  bodyCells,
  canBodyStop,
  cellIndex,
  cellLabel,
  describeMovement,
  setCell,
  type BattleMap,
  type Pos,
  type Terrain,
} from '../rules/battleMap'
import { allTerrains, findTerrain } from '../rules/terrains'
import {
  MAP_SIZE_SQUARES,
  distanceForFeet,
  generateMap,
  placeCombatants,
  rollStartingDistance,
  type MapSize,
} from '../rules/battleMapGen'
import BattleMapView, { ZOOM_DEFAULT, type MapToken } from './BattleMapView'
import { clearFight, loadFight, saveFight } from '../storage/fightSave'
import { saveStore } from '../storage/store'
import { findClass } from '../rules/classes'
import { monsterInfo, spellInfo } from '../rules/itemInfo'
import { findSpell } from '../rules/spells'
import { useItemInfo } from './itemInfo/ItemInfoContext'
import MonsterToken from './MonsterToken'
import {
  allMonsters,
  findMonster,
  hitDiceCount,
  queryMonsters,
  resolveMonster,
  spawnGroup,
  spawnMonster,
  type Monster,
  type MonsterInstance,
} from '../rules/monsters'
import { allWeapons } from '../rules/weapons'
import { clampFightDifficulty, describeFight, findFight, generateUrbanFight } from '../rules/urbanFight'
import { urbanFightData } from '../data/urbanData'
import './CharacterCreator.css'

type Props = {
  open: boolean
  onClose: () => void
  /** Shown during setup (urban fights: 1d8 + T/2). */
  fightDifficulty?: number | null
  /** The adventure's threat T: with a fight difficulty, the urban fight table can generate the foes. */
  threat?: number | null
  /** The fight ended: won or lost, with a summary line for the scene log. */
  onFinish: (outcome: CombatOutcome, summary: string) => void
  /** Which fight this is (e.g. the scene): a saved fight with this key is resumed; any other is dropped. */
  fightKey: string
  /** A saved fight was found and resumed: open the window. */
  onResume?: () => void
  /** The battle map's terrain type to start with (the player can change it). */
  terrain?: string
  /** Enemies already rolled (wilderness encounters). Read when the window is mounted. */
  presetGroups?: { label: string; monsters: MonsterInstance[]; log: string[] }[]
  /** A set starting distance in feet (wilderness: after the approach phase) instead of 2d6 × 10'. */
  startFeet?: number
  /** Who has surprise to begin with (an ambush: the enemies). */
  presetSurprise?: CombatSide | 'none'
  /** A ready battle map (a dungeon room): used instead of generating one from the terrain. */
  presetMap?: BattleMap
}

type Group = {
  id: string
  label: string
  monsters: MonsterInstance[]
  log: string[]
}

/** The battle map being set up: generated, then edited; enemies are re-placed when the list changes. */
type SetupMap = {
  map: BattleMap
  /** Terrain type key (terrain/*.json). */
  terrain: string
  size: MapSize
  startFeet: number
  hero: Pos
  enemies: Record<string, Pos>
  log: string[]
}

/** Map editor tools: move a token, paint a terrain, or add / remove water. */
type Tool = 'move' | Terrain | 'water' | 'dry'

/** The hero walks 30' on the map. */
const HERO_ON_MAP = {
  mode: 'walk',
  feet: HERO_MOVE_SQUARES * SQUARE_FEET,
  swims: false,
} as const

const placeables = (groups: readonly Group[]) =>
  groups.flatMap((g) => g.monsters).map((m) => ({ id: m.id, size: m.size, movement: m.movement }))

const QUICK_DEFAULT = {
  name: '',
  hitDice: '1',
  armorClass: '12',
  attack: '1 weapon +1 1d6',
  morale: '8',
  count: '1',
}

/**
 * A fight (rules in src/rules/combat.ts). **Setup:** add enemies, from monsters/ (number appearing rolled,
 * weapons and treasure too) or a quick enemy typed in; choose who has surprise. **Fight:** the hero's turn
 * (move, one action, the Fray Die once), then End turn: the enemies act in initiative order. The DM can call
 * morale checks. HP changes go straight to the character sheet.
 */
export default function CombatWindow({
  open,
  onClose,
  fightDifficulty = null,
  threat = null,
  onFinish,
  fightKey,
  onResume,
  terrain: initialTerrain = 'dungeon',
  presetGroups,
  startFeet,
  presetSurprise = 'none',
  presetMap,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const heroActions = useHeroActions()
  const bindItemInfo = useItemInfo()
  const [groups, setGroups] = useState<Group[]>(() =>
    (presetGroups ?? []).map((g) => ({ id: crypto.randomUUID(), label: g.label, monsters: g.monsters, log: g.log })),
  )
  const [surprise, setSurprise] = useState<CombatSide | 'none'>(presetSurprise)
  const [search, setSearch] = useState('')
  const [minHd, setMinHd] = useState('')
  const [maxHd, setMaxHd] = useState('')
  const [quick, setQuick] = useState(QUICK_DEFAULT)
  const [quickError, setQuickError] = useState<string | null>(null)
  const [combat, setCombat] = useState<CombatState | null>(null)
  const [attackId, setAttackId] = useState('')
  const [targetId, setTargetId] = useState('')
  /** Battle map zoom (%), shared by the setup and fight maps. */
  const [mapZoom, setMapZoom] = useState(ZOOM_DEFAULT)
  const monsterCount = useMemo(() => allMonsters().length, [])
  /** Monster search: only those living in this terrain ('' = any). */
  const [livesIn, setLivesIn] = useState('')
  const hdBound = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? null : Number(v))
  const results = useMemo(
    () =>
      queryMonsters({
        text: search,
        minHd: hdBound(minHd),
        maxHd: hdBound(maxHd),
        terrain: livesIn || null,
        limit: 25,
      }),
    [search, minHd, maxHd, livesIn],
  )

  const [terrainKey, setTerrainKey] = useState<string>(initialTerrain)
  const [setupMap, setSetupMap] = useState<SetupMap | null>(null)
  const [tool, setTool] = useState<Tool>('move')
  const [picked, setPicked] = useState<string | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  // A fight saved for this scene is resumed (reload mid-fight); a fight saved for another one is stale.
  const resumeRef = useRef(onResume)
  useEffect(() => {
    resumeRef.current = onResume
  })
  useEffect(() => {
    let alive = true
    void loadFight(saveStore).then((saved) => {
      if (!alive || !saved) return
      if (saved.key !== fightKey) {
        void clearFight(saveStore)
        return
      }
      setCombat(saved.combat)
      setAttackId(saved.combat.hero.attacks[0]?.id ?? '')
      setTargetId(livingEnemies(saved.combat)[0]?.id ?? '')
      resumeRef.current?.()
    })
    return () => {
      alive = false
    }
  }, [fightKey])

  /** Generates a map: rolls the distance (the size follows), lays out the terrain, places everyone. */
  const generate = (terrain: string, list: readonly Group[]): SetupMap => {
    if (presetMap) {
      // A dungeon room: 2d6 × 10' as usual, but no farther than the room allows.
      const roll = startFeet !== undefined ? distanceForFeet(startFeet) : rollStartingDistance()
      const squares = Math.max(1, Math.min(roll.squares, presetMap.width - 3))
      const placed = placeCombatants(presetMap, squares, placeables(list))
      const capped = squares < roll.squares ? ` (the room allows ${squares * SQUARE_FEET}')` : ''
      return {
        map: placed.map,
        terrain,
        size: 'medium',
        startFeet: squares * SQUARE_FEET,
        hero: placed.hero,
        enemies: placed.enemies,
        log: [`${roll.log.replace(/: (small|medium|large) map.*$/, '')}${capped}; the room is ${presetMap.width - 2}×${presetMap.height - 2} squares.`, ...placed.log],
      }
    }
    const distance = startFeet !== undefined ? distanceForFeet(startFeet) : rollStartingDistance()
    const all = list.flatMap((g) => g.monsters)
    const swimmer = all.find((m) => m.movement.mode === 'swim')
    const recipe = (findTerrain(terrain) ?? allTerrains()[0]).battleMap
    const map = generateMap(recipe, distance.size, undefined, { waterHeavy: !!swimmer })
    const placed = placeCombatants(map, distance.squares, placeables(list))
    return {
      map: placed.map,
      terrain,
      size: distance.size,
      startFeet: distance.feet,
      hero: placed.hero,
      enemies: placed.enemies,
      log: [distance.log, ...(swimmer ? [`${swimmer.name} only swims: mostly water.`] : []), ...placed.log],
    }
  }
  /** The enemy list changed: keep the map, place everyone again. */
  const changeGroups = (next: Group[]) => {
    setGroups(next)
    if (!setupMap) return
    const placed = placeCombatants(setupMap.map, setupMap.startFeet / SQUARE_FEET, placeables(next))
    setSetupMap({
      ...setupMap,
      map: placed.map,
      hero: placed.hero,
      enemies: placed.enemies,
    })
    setPicked(null)
  }

  /** The map editor: paint terrain, or move the picked token to a free square it can stand on. */
  const editCell = (pos: Pos, drag: boolean) => {
    if (!setupMap) return
    const all = groups.flatMap((g) => g.monsters)
    const bodies = [
      {
        id: 'hero',
        pos: setupMap.hero,
        size: 'normal' as const,
        movement: HERO_ON_MAP,
      },
      ...all
        .filter((m) => setupMap.enemies[m.id])
        .map((m) => ({
          id: m.id,
          pos: setupMap.enemies[m.id],
          size: m.size,
          movement: m.movement,
        })),
    ]
    const map = setupMap.map
    const squaresOf = (except: string | null) =>
      new Set(bodies.filter((b) => b.id !== except).flatMap((b) => bodyCells(b).map((c) => cellIndex(map, c.x, c.y))))
    if (tool === 'move') {
      if (drag || !picked) return
      const who = bodies.find((b) => b.id === picked)
      if (!who) return
      const taken = squaresOf(picked)
      const cells = bodyCells({ pos, size: who.size })
      const fits =
        cells.every((c) => c.x < map.width && c.y < map.height) &&
        canBodyStop(map, pos, who.size, who.movement) &&
        !cells.some((c) => taken.has(cellIndex(map, c.x, c.y)))
      if (!fits) return
      setSetupMap(
        picked === 'hero'
          ? { ...setupMap, hero: pos }
          : { ...setupMap, enemies: { ...setupMap.enemies, [picked]: pos } },
      )
      setPicked(null)
      return
    }
    // Squares under a token aren't painted (a token could end up inside a wall).
    if (squaresOf(null).has(cellIndex(map, pos.x, pos.y))) return
    const change = tool === 'water' ? { water: true } : tool === 'dry' ? { water: false } : { terrain: tool }
    setSetupMap({ ...setupMap, map: setCell(map, pos, change) })
  }

  const addMonsterGroup = (m: Monster) => {
    const { monsters: spawned, log } = spawnGroup(m, allWeapons())
    changeGroups([...groups, { id: crypto.randomUUID(), label: m.name, monsters: spawned, log }])
  }
  // Urban fights: the difficulty table names the foes (counts and stats scale with T).
  const urbanRow = fightDifficulty !== null && threat !== null ? findFight(urbanFightData(), fightDifficulty) : null
  const [urbanGenerated, setUrbanGenerated] = useState(false)
  const addUrbanFoes = () => {
    if (fightDifficulty === null || threat === null) return
    const heroLevel = heroActions.current()?.combatProfile().level ?? 1
    const fight = generateUrbanFight(urbanFightData(), fightDifficulty, threat, heroLevel, allWeapons())
    changeGroups([
      ...groups,
      ...fight.groups.map((x) => ({
        id: crypto.randomUUID(),
        label: x.foe.name,
        monsters: x.monsters,
        log: x.log,
      })),
    ])
    setUrbanGenerated(true)
  }

  const addQuickEnemy = () => {
    try {
      const m = resolveMonster({
        key: 'quick',
        name: quick.name.trim() || 'Enemy',
        armor_class: Number(quick.armorClass),
        hit_dice: quick.hitDice.trim(),
        movement: "30'",
        number_appearing: 1,
        morale: Number(quick.morale),
        attacks: [quick.attack],
        treasure: null,
        description: 'A quick enemy.',
      })
      const count = Math.max(1, Math.min(20, Number.parseInt(quick.count, 10) || 1))
      const spawned = Array.from({ length: count }, () => spawnMonster(m, allWeapons()))
      const armed = spawned.filter((x) => x.weapon).map((x) => x.weapon!.name)
      changeGroups([
        ...groups,
        {
          id: crypto.randomUUID(),
          label: m.name,
          monsters: spawned,
          log: armed.length ? [`Weapons: ${armed.join(', ')}`] : [],
        },
      ])
      setQuickError(null)
    } catch (err) {
      setQuickError((err as Error).message.replace(/^monster "quick": /, ''))
    }
  }

  const begin = () => {
    const hero = heroActions.current()?.combatProfile()
    if (!hero) return
    // Several enemies with the same name get numbers ("Goblin 1", "Goblin 2").
    const all = groups.flatMap((g) => g.monsters)
    const counts = new Map<string, number>()
    for (const m of all) counts.set(m.name, (counts.get(m.name) ?? 0) + 1)
    const seen = new Map<string, number>()
    const named = all.map((m) => {
      if ((counts.get(m.name) ?? 0) < 2) return m
      const n = (seen.get(m.name) ?? 0) + 1
      seen.set(m.name, n)
      return { ...m, name: `${m.name} ${n}` }
    })
    // No map generated yet: make one now.
    const m = setupMap ?? generate(terrainKey, groups)
    const battle: BattleSetup = {
      map: m.map,
      terrain: m.terrain,
      size: m.size,
      startFeet: m.startFeet,
      hero: m.hero,
      enemies: m.enemies,
    }
    const started = startCombat(
      hero,
      named.map((instance) => ({ instance })),
      surprise === 'none' ? null : surprise,
      undefined,
      battle,
    )
    const state = m.log.length ? { ...started, log: [started.log[0], ...m.log, ...started.log.slice(1)] } : started
    setAttackId(hero.attacks[0]?.id ?? '')
    setTargetId(state.enemies[0]?.id ?? '')
    apply(state, hero.hp)
  }

  // Every change: keep the sheet's HP in step with the fight.
  const apply = (next: CombatState, previousHp: number = combat?.hero.hp ?? next.hero.hp) => {
    if (next.hero.hp !== previousHp) heroActions.current()?.setHp(next.hero.hp)
    const alive = livingEnemies(next)
    if (!alive.some((e) => e.id === targetId) && alive[0]) setTargetId(alive[0].id)
    setCombat(next)
    // Saved until the fight is concluded (Continue / Face the consequences), so a reload resumes it.
    void saveFight(saveStore, { key: fightKey, combat: next })
  }

  const finish = () => {
    if (!combat?.outcome) return
    const rounds = combat.round
    const dead = combat.enemies.filter((e) => e.status === 'dead').length
    const fled = combat.enemies.filter((e) => e.status === 'fled').length
    const summary =
      `Fight ${combat.outcome} after ${rounds} round${rounds === 1 ? '' : 's'}` +
      ` (${dead} dead${fled ? `, ${fled} fled` : ''}; you: ${combat.hero.hp}/${combat.hero.maxHp} HP).`
    const outcome = combat.outcome
    setCombat(null)
    setGroups([])
    setSetupMap(null)
    setPicked(null)
    setUrbanGenerated(false)
    void clearFight(saveStore)
    onFinish(outcome, summary)
  }

  const fray = combat ? frayTargets(combat, attackId) : []
  const problem = (kind: 'move' | 'action' | 'fray') =>
    combat ? heroActionProblem(combat, kind, attackId) : 'No fight'
  const target = combat?.enemies.find((e) => e.id === targetId && e.status === 'active')
  const attackProblem = combat ? heroAttackProblem(combat, attackId, targetId) : 'No fight'
  const attackMods = combat && !attackProblem ? heroAttackModifiers(combat, attackId, targetId) : []
  const moveOptions = useMemo(
    () => (combat ? heroMoveOptions(combat) : new Map<number, { cost: number; dash: boolean }>()),
    [combat],
  )
  const highlights = useMemo(
    () => new Map([...moveOptions].map(([i, o]) => [i, o.dash ? ('dash' as const) : ('move' as const)])),
    [moveOptions],
  )

  // Tokens: the hero and every enemy still on the map (the dead stay, faded).
  const setupTokens: MapToken[] = setupMap
    ? [
        {
          id: 'hero',
          kind: 'hero',
          name: 'You',
          pos: setupMap.hero,
          size: 'normal',
          token: heroActions.current()?.combatProfile().token,
          selected: picked === 'hero',
        },
        ...groups
          .flatMap((g) => g.monsters)
          .filter((m) => setupMap.enemies[m.id])
          .map((m) => ({
            id: m.id,
            kind: 'enemy' as const,
            name: m.name,
            pos: setupMap.enemies[m.id],
            size: m.size,
            token: m.token,
            selected: picked === m.id,
          })),
      ]
    : []
  const fightTokens: MapToken[] = combat?.field
    ? [
        {
          id: 'hero',
          kind: 'hero',
          name: combat.hero.name,
          pos: combat.field.hero,
          size: 'normal',
          token: combat.hero.token,
        },
        ...combat.enemies
          .filter((e) => e.pos && e.status !== 'fled')
          .map((e) => ({
            id: e.id,
            kind: 'enemy' as const,
            name: e.name,
            pos: e.pos!,
            size: e.size,
            // Fights saved before tokens existed have none: take the monster's own.
            token: e.token || findMonster(e.key)?.token,
            dead: e.status === 'dead',
            selected: e.id === targetId,
          })),
      ]
    : []

  return (
    <dialog
      ref={dialogRef}
      className="shop creator combat"
      aria-labelledby="combat-title"
      onClose={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <header className="shop-header">
        <h2 id="combat-title">
          {combat ? `Fight: round ${combat.round === 0 ? 'surprise' : combat.round}` : 'Set up the fight'}
        </h2>
        {fightDifficulty !== null && <span className="shop-purse">Fight difficulty {fightDifficulty}</span>}
        <button
          type="button"
          className="shop-close"
          aria-label="Close"
          onClick={onClose}
          disabled={!!combat && !combat.outcome}
        >
          ×
        </button>
      </header>

      {!combat && (
        <div className="shop-panel combat-setup">
          {fightDifficulty !== null && urbanRow && threat !== null ? (
            <div className="creator-help">
              <p>
                Fight difficulty {fightDifficulty}
                {clampFightDifficulty(fightDifficulty) !== fightDifficulty && ' (uses 11)'}:{' '}
                <strong>{describeFight(urbanFightData(), urbanRow, threat)}</strong>{' '}
                <span className="plot-note">
                  ({describeFight(urbanFightData(), urbanRow)}, T {threat})
                </span>
              </p>
              <button
                type="button"
                className="creator-primary"
                onClick={addUrbanFoes}
                disabled={urbanGenerated && groups.length > 0}
              >
                {urbanGenerated && groups.length > 0 ? 'Foes generated' : 'Generate these foes'}
              </button>
            </div>
          ) : (
            fightDifficulty !== null && (
              <p className="creator-help">
                Fight difficulty {fightDifficulty} (1d8 + T/2): choose enemies to match it.
              </p>
            )
          )}
          <h3>Enemies</h3>
          {groups.length === 0 ? (
            <p className="npc-empty">No enemies yet.</p>
          ) : (
            <ul className="combat-groups">
              {groups.map((g) => (
                <li key={g.id}>
                  <MonsterToken token={g.monsters[0].token} />
                  <strong {...bindItemInfo(monsterInfo(g.monsters[0]))}>
                    {g.monsters.length} × {g.label}
                  </strong>{' '}
                  (HD {g.monsters[0].hitDice}, {g.monsters[0].hp} HP, AC {g.monsters[0].armorClass}, morale{' '}
                  {g.monsters[0].morale}){g.log.length > 0 && <span className="plot-note"> {g.log.join('. ')}</span>}
                  <button
                    type="button"
                    className="plot-redraw"
                    onClick={() => changeGroups(groups.filter((y) => y.id !== g.id))}
                  >
                    remove
                  </button>
                </li>
              ))}
            </ul>
          )}

          <h3>From the monster list ({monsterCount})</h3>
          {monsterCount === 0 ? (
            <p className="creator-help">
              No monsters yet: add some to monsters/ (see monsters/README.md), or use a quick enemy.
            </p>
          ) : (
            <>
              <div className="combat-quick">
                <label>
                  Name{' '}
                  <input value={search} placeholder="orc, giant ant…" onChange={(e) => setSearch(e.target.value)} />
                </label>
                <label>
                  HD from{' '}
                  <input value={minHd} size={3} inputMode="numeric" onChange={(e) => setMinHd(e.target.value)} />
                </label>
                <label>
                  to <input value={maxHd} size={3} inputMode="numeric" onChange={(e) => setMaxHd(e.target.value)} />
                </label>
                <label title="Where the monster lives (monsters without terrain data are hidden by a filter)">
                  Lives in{' '}
                  <select value={livesIn} onChange={(e) => setLivesIn(e.target.value)}>
                    <option value="">any terrain</option>
                    {allTerrains().map((t) => (
                      <option key={t.key} value={t.key}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {results.length === 0 ? (
                <p className="npc-empty">No monster matches.</p>
              ) : (
                <ul className="combat-results">
                  {results.map((m) => (
                    <li key={m.key}>
                      <button type="button" onClick={() => addMonsterGroup(m)}>
                        Add
                      </button>{' '}
                      <MonsterToken token={m.token} />
                      <strong {...bindItemInfo(monsterInfo(m))}>{m.name}</strong>{' '}
                      <span className="plot-note">
                        HD {m.hitDice} · AC {m.armorClass} · morale {m.morale} · appearing {m.numberAppearing} ·{' '}
                        {m.attacks.map((a) => a.text).join(' or ')}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {results.length === 25 && <p className="creator-help">Showing the first 25: narrow the search.</p>}
            </>
          )}

          <h3>Quick enemy</h3>
          <div className="combat-quick">
            <label>
              Name{' '}
              <input
                value={quick.name}
                placeholder="Thug"
                onChange={(e) => setQuick({ ...quick, name: e.target.value })}
              />
            </label>
            <label>
              HD{' '}
              <input value={quick.hitDice} size={4} onChange={(e) => setQuick({ ...quick, hitDice: e.target.value })} />
            </label>
            <label>
              AC{' '}
              <input
                value={quick.armorClass}
                size={3}
                onChange={(e) => setQuick({ ...quick, armorClass: e.target.value })}
              />
            </label>
            <label>
              Attack{' '}
              <input value={quick.attack} size={16} onChange={(e) => setQuick({ ...quick, attack: e.target.value })} />
            </label>
            <label>
              Morale{' '}
              <input value={quick.morale} size={3} onChange={(e) => setQuick({ ...quick, morale: e.target.value })} />
            </label>
            <label>
              How many{' '}
              <input value={quick.count} size={3} onChange={(e) => setQuick({ ...quick, count: e.target.value })} />
            </label>
            <button type="button" onClick={addQuickEnemy}>
              Add
            </button>
          </div>
          {quickError && <p className="combat-error">{quickError}</p>}

          <h3>Battle map</h3>
          <div className="combat-quick">
            <label>
              Terrain{' '}
              <select value={terrainKey} onChange={(e) => setTerrainKey(e.target.value)}>
                {allTerrains().map((t) => (
                  <option key={t.key} value={t.key} title={t.description}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => {
                setSetupMap(generate(terrainKey, groups))
                setPicked(null)
              }}
            >
              {setupMap ? 'Generate a new map' : 'Generate the map'}
            </button>
            <span className="plot-note">
              Starting distance 2d6 × 10'; the map is {MAP_SIZE_SQUARES.small}², {MAP_SIZE_SQUARES.medium}² or{' '}
              {MAP_SIZE_SQUARES.large}² squares (5' each) to fit it. Without one, Start makes one.
            </span>
          </div>
          {setupMap && (
            <>
              <p className="creator-help">
                {findTerrain(setupMap.terrain)?.name ?? setupMap.terrain}, {setupMap.size} ({setupMap.map.width}×{setupMap.map.height}): the
                nearest enemy {setupMap.startFeet}' away. {setupMap.log.slice(1).join(' ')}
              </p>
              <div className="bm-tools" role="radiogroup" aria-label="Map editor tool">
                <label>
                  <input type="radio" name="bm-tool" checked={tool === 'move'} onChange={() => setTool('move')} /> Move
                  a token
                  {tool === 'move' && <span className="plot-note"> (click it, then a square)</span>}
                </label>
                {TERRAINS.map((t) => (
                  <label key={t} title={TERRAIN_INFO[t].description}>
                    <input type="radio" name="bm-tool" checked={tool === t} onChange={() => setTool(t)} />{' '}
                    <span className={`bm-swatch bm-${t}`} />
                    {TERRAIN_INFO[t].name}
                  </label>
                ))}
                <label title="Water on any square: walkers pay double">
                  <input type="radio" name="bm-tool" checked={tool === 'water'} onChange={() => setTool('water')} />{' '}
                  <span className="bm-swatch bm-floor bm-water" />
                  Water
                </label>
                <label>
                  <input type="radio" name="bm-tool" checked={tool === 'dry'} onChange={() => setTool('dry')} /> Remove
                  water
                </label>
              </div>
              <BattleMapView
                map={setupMap.map}
                tokens={setupTokens}
                zoom={mapZoom}
                onZoomChange={setMapZoom}
                inspect={(id) => {
                  const m = groups.flatMap((g) => g.monsters).find((x) => x.id === id)
                  return m ? monsterInfo(m) : null
                }}
                onCell={editCell}
                onToken={(id) => {
                  setTool('move')
                  setPicked((p) => (p === id ? null : id))
                }}
              />
            </>
          )}

          <h3>Surprise</h3>
          <div className="scene-buttons">
            {(['none', 'hero', 'enemies'] as const).map((v) => (
              <label key={v}>
                <input type="radio" name="surprise" checked={surprise === v} onChange={() => setSurprise(v)} />{' '}
                {v === 'none'
                  ? 'No surprise'
                  : v === 'hero'
                    ? 'You strike first (free round)'
                    : 'They ambush you (free round)'}
              </label>
            ))}
          </div>

          <div className="creator-nav">
            <button type="button" className="creator-primary" disabled={groups.length === 0} onClick={begin}>
              Start the fight
            </button>
          </div>
        </div>
      )}

      {combat && (
        <div className="shop-panel combat-fight-layout">
          {combat.field && (
            <div className="combat-map">
              <BattleMapView
                map={combat.field.map}
                tokens={fightTokens}
                zoom={mapZoom}
                onZoomChange={setMapZoom}
                inspect={(id) => {
                  const e = combat.enemies.find((x) => x.id === id)
                  return e ? monsterInfo(e) : null
                }}
                highlights={combat.outcome ? undefined : highlights}
                onCell={(pos, drag) => {
                  if (!drag && moveOptions.has(cellIndex(combat.field!.map, pos.x, pos.y)))
                    apply(heroMoveTo(combat, pos))
                }}
                onToken={(id) => {
                  if (combat.enemies.some((e) => e.id === id && e.status === 'active')) setTargetId(id)
                }}
              />
              <p className="plot-note">
                {combat.outcome
                  ? 'The fight is over.'
                  : `Move: ${Math.max(0, moveLeft(combat)) * SQUARE_FEET}' left${
                      combat.turn.action
                        ? ''
                        : ` (+${HERO_MOVE_SQUARES * SQUARE_FEET}' with your action: dashed squares)`
                    }. Click a highlighted square to move, an enemy to target it.`}
              </p>
            </div>
          )}
          <div className="combat-fight">
            <p className="combat-hero">
              <strong>{combat.hero.name}</strong>: {combat.hero.hp}/{combat.hero.maxHp} HP, AC {combat.hero.armorClass},
              level {combat.hero.level}
              {combat.hero.frayDie &&
                `, Fray Die ${combat.hero.frayDie}${combat.hero.omniFray ? ' (hits anyone)' : ''}`}
            </p>

            <table className="combat-enemies">
              <thead>
                <tr>
                  <th>Enemy</th>
                  <th>HP</th>
                  <th>AC</th>
                  <th>HD</th>
                  <th>Init.</th>
                  <th>Morale</th>
                  {combat.field && <th title="Square and size (the DM can change the size)">Where</th>}
                  <th />
                </tr>
              </thead>
              <tbody>
                {initiativeOrder(combat.enemies).map((e) => (
                  <tr
                    key={e.id}
                    className={e.status !== 'active' ? 'combat-out' : e.id === targetId ? 'combat-target' : undefined}
                  >
                    <td>
                      <label>
                        <input
                          type="radio"
                          name="target"
                          disabled={e.status !== 'active'}
                          checked={e.id === targetId}
                          onChange={() => setTargetId(e.id)}
                        />{' '}
                        <MonsterToken token={e.token} />
                        <span {...bindItemInfo(monsterInfo(e))}>{e.name}</span>
                        {e.weapon && <span className="plot-note"> ({e.weapon.name})</span>}
                      </label>
                      {e.spells.length > 0 && (
                        <EnemySpells
                          enemy={e}
                          disabled={!!combat.outcome || e.status !== 'active'}
                          onToggle={(i, used) => apply(setEnemySpellUsed(combat, e.id, i, used))}
                        />
                      )}
                    </td>
                    <td>{e.status === 'active' ? `${e.hp}/${e.maxHp}` : e.status}</td>
                    <td>{e.armorClass}</td>
                    <td>{hitDiceCount(e.hitDice)}</td>
                    <td>{e.initiative}</td>
                    <td title={`${e.moraleChecks}/2 checks`}>
                      {e.morale}
                      {e.steadfast ? ' (hardened)' : ''}
                    </td>
                    {combat.field && (
                      <td title={`Moves ${describeMovement(e.movement)}`}>
                        {e.pos ? cellLabel(e.pos) : '—'}{' '}
                        {e.status === 'active' && !combat.outcome ? (
                          <button
                            type="button"
                            className="plot-redraw"
                            title={e.size === 'large' ? 'Make it one square' : 'Make it large (2×2)'}
                            onClick={() => apply(setEnemySize(combat, e.id, e.size === 'large' ? 'normal' : 'large'))}
                          >
                            {e.size === 'large' ? '2×2' : '1×1'}
                          </button>
                        ) : (
                          e.size === 'large' && '2×2'
                        )}
                      </td>
                    )}
                    <td>
                      {canCheckMorale(e) && !combat.outcome && (
                        <button
                          type="button"
                          className="plot-redraw"
                          onClick={() => apply(callMoraleCheck(combat, e.id))}
                        >
                          morale
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {!combat.outcome ? (
              <>
                <div className="scene-buttons">
                  <select value={attackId} onChange={(e) => setAttackId(e.target.value)} aria-label="Weapon">
                    {combat.hero.attacks.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.damage}
                        {a.rangeFt ? `, ${a.rangeFt}'` : ''})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!!attackProblem}
                    title={attackProblem ?? undefined}
                    onClick={() => apply(heroAttack(combat, attackId, targetId))}
                  >
                    Attack {target?.name ?? ''}
                    {attackMods.length > 0 && ` (${attackMods.map((m) => `${m.source} ${m.amount}`).join(', ')})`}
                  </button>
                  <button
                    type="button"
                    disabled={!!problem('fray') || !fray.some((e) => e.id === targetId)}
                    title={
                      problem('fray') ??
                      (fray.some((e) => e.id === targetId)
                        ? undefined
                        : combat.field
                          ? `The Fray Die only hits HD ≤ ${combat.hero.level}, in reach of the selected weapon`
                          : `The Fray Die only hits HD ≤ ${combat.hero.level}`)
                    }
                    onClick={() => apply(heroFray(combat, targetId, undefined, attackId))}
                  >
                    Fray Die{combat.turn.fray ? ' (used)' : ''}
                  </button>
                  {!combat.field && (
                    <button type="button" disabled={!!problem('move')} onClick={() => apply(heroMove(combat))}>
                      {combat.turn.moveUsed > 0 ? "Move 30' again (action)" : "Move 30'"}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!!problem('action')}
                    title="Cast from the character sheet, then mark your action used here"
                    onClick={() => apply(heroOtherAction(combat, 'cast a spell or do something else'))}
                  >
                    Spell / other
                  </button>
                </div>
                <div className="scene-buttons">
                  <button type="button" className="creator-primary" onClick={() => apply(endHeroTurn(combat))}>
                    End turn
                  </button>
                  <button type="button" onClick={() => apply(callMoraleCheck(combat, null))}>
                    Morale check (all)
                  </button>
                  <button
                    type="button"
                    className="scene-rest"
                    onClick={() => {
                      if (window.confirm('Break off the fight? It counts as a lost fight.')) apply(heroGivesUp(combat))
                    }}
                  >
                    Give up
                  </button>
                </div>
              </>
            ) : (
              <div className={`scene-outcome ${combat.outcome === 'won' ? 'scene-won' : 'scene-lost'}`}>
                <p>
                  <strong>{combat.outcome === 'won' ? 'Victory!' : 'Defeat.'}</strong>
                </p>
                {quickHealAmount(combat) > 0 && (
                  <button
                    type="button"
                    title="Heal up to 2 HP of the damage taken in this fight (not older wounds)."
                    onClick={() => apply(quickHeal(combat))}
                  >
                    Catch your breath (+{quickHealAmount(combat)} HP)
                  </button>
                )}
                <button type="button" className="creator-primary" onClick={finish}>
                  {combat.outcome === 'won' ? 'Continue' : 'Face the consequences'}
                </button>
              </div>
            )}

            <ol className="combat-log" reversed>
              {[...combat.log].reverse().map((line, i) => (
                <li key={combat.log.length - i}>{line}</li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </dialog>
  )
}

/** A spellcasting enemy's spells, one per slot: the DM ticks one when the enemy casts it. */
function EnemySpells({
  enemy,
  disabled,
  onToggle,
}: {
  enemy: Enemy
  disabled: boolean
  onToggle: (index: number, used: boolean) => void
}) {
  const bindItemInfo = useItemInfo()
  const cls = enemy.casterClass ? findClass(enemy.casterClass) : undefined
  return (
    <div className="combat-spells">
      <span className="plot-note">
        Spells ({enemy.casterClass} level {enemy.casterLevel}):
      </span>
      {enemy.spells.map((sp, i) => {
        const spell = findSpell(sp.key)
        const info = spell && cls ? bindItemInfo(spellInfo(spell, cls)) : {}
        return (
          <label key={i} className={sp.used ? 'combat-spell-used' : undefined} title="Tick when the enemy casts it">
            <input
              type="checkbox"
              checked={sp.used}
              disabled={disabled}
              onChange={(ev) => onToggle(i, ev.target.checked)}
            />{' '}
            <span {...info}>
              <ItemIcon category="spells" itemKey={sp.key} size={16} />
              {sp.name} <span className="plot-note">({sp.level})</span>
            </span>
          </label>
        )
      })}
    </div>
  )
}
