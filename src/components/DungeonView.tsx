import { useMemo, useState } from 'react'
import CombatWindow from './CombatWindow'
import DefyDeathButton from './DefyDeathButton'
import { useAdventure } from '../game/AdventureContext'
import { useDungeons } from '../game/DungeonContext'
import { useHeroActions } from '../game/HeroActionsContext'
import { useNpcs } from '../game/NpcContext'
import { useWorld } from '../game/WorldContext'
import { dungeonData } from '../data/dungeonData'
import { uneTables } from '../data/uneTables'
import { rollDice, rollDie } from '../rules/dice'
import {
  addSecretRoom,
  collapseNear,
  exploreProblem,
  exploredCount,
  findRoom,
  levelsOf,
  roomsWithin,
  totalLocations,
  updateRoom,
  SLOT_PITCH,
  TURN_DAYS,
  type DungeonRoom,
  type DungeonState,
} from '../rules/dungeon'
import { roomBattleMap } from '../rules/dungeonBattleMap'
import {
  hazardOfKind,
  intruderEncounter,
  lairEncounter,
  rollTreasure,
  type RoomEncounter,
  type RoomFeature,
  type RoomHazard,
} from '../rules/dungeonContents'
import type { Mechanic } from '../rules/dungeonData'
import {
  busyProblem,
  canWalkOut,
  encounterDone,
  explore,
  firstAid,
  leaveDungeon,
  magicMove,
  moveTo,
  passTurns,
  resolveHazard,
  search,
  takeTreasure,
  unexploredNeighbours,
  type Expedition,
  type StepResult,
  type TurnContext,
} from '../rules/dungeonTurns'
import { eventDifficulty, threatDice } from '../rules/events'
import { shDamagePoints } from '../rules/healing'
import { formatMoney } from '../rules/money'
import { createNpc } from '../rules/npc'
import { describeRoll, findRoll, resolveRoll } from '../rules/rolls'
import { scrollSpells } from '../rules/scrolls'
import { allSpells } from '../rules/spells'
import { generateProfile, profileTitle } from '../rules/une'
import { dungeonLocationId } from '../rules/location'
import { nearestSettlement, type WorldState } from '../rules/world'
import './DungeonView.css'

/** Saves a hero may pick for a hazard (the app suggests one; the player can change it, user). */
const SAVES = ['strength_save', 'dexterity_save', 'constitution_save', 'intelligence_save', 'wisdom_save', 'charisma_save']
const saveName = (key: string) => findRoll(key)?.name ?? key
/** Pixels per dungeon square on the map. */
const SQ = 14
const PAD = 10

/**
 * The Dungeon tab (DESIGN_NOTES "Dungeon adventures"): the dungeon's map (one level at a time, switched with
 * the level buttons), the hero's room and what is in it, the turn actions, and the expedition log.
 */
export default function DungeonView() {
  const dungeons = useDungeons()
  const { state: adventureState, endAdventure } = useAdventure()
  const heroActions = useHeroActions()
  const { updateWorld } = useWorld()
  const { addNpcs } = useNpcs()
  const [error, setError] = useState<string | null>(null)
  const [viewLevel, setViewLevel] = useState<number | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [fight, setFight] = useState<{ which: 'room' | 'wandering'; surprise: 'hero' | 'enemies' | 'none'; open: boolean } | null>(null)
  /** A failed save-or-die: Defy Death or perish. */
  const [pendingDeath, setPendingDeath] = useState(false)

  const d = dungeons.current
  const e = dungeons.expedition
  const adventure = adventureState.current
  const stale = !!e && !(adventure?.type === 'dungeon' && adventure.dungeonId === e.dungeonId)

  if (!d || !e || stale) {
    return (
      <div className="dungeon-empty">
        <p>No expedition is under way.</p>
        <p>Find a dungeon on the world map and choose “Go into the dungeon” during a wilderness adventure.</p>
        {stale && (
          <button type="button" onClick={() => dungeons.set({ ...dungeons.latest(), expedition: null })}>
            Forget the old expedition
          </button>
        )}
      </div>
    )
  }

  const data = dungeonData()
  const actions = heroActions.current()
  const T = d.threat.value
  const dc = eventDifficulty(T)
  const room = findRoom(d, e.roomId)
  const category = data.categories.find((c) => c.key === d.category)
  const type = data.types.find((t) => t.key === d.typeKey)
  const level = viewLevel ?? room?.level ?? 0
  const ctx = (): TurnContext => ({ data, heroLevel: actions?.combatProfile().level ?? 1, rng: Math.random })
  const locationId = dungeonLocationId(d.id)

  // ---- state helpers: compute (with dice) here, then store whole.
  const commit = (dungeon: DungeonState, expedition: Expedition | null, turns = 0) => {
    const s = dungeons.latest()
    dungeons.set({ dungeons: { ...s.dungeons, [dungeon.id]: dungeon }, expedition })
    if (turns > 0) updateWorld((w) => ({ ...w, day: w.day + turns * TURN_DAYS }))
    setError(null)
  }
  const fresh = () => {
    const s = dungeons.latest()
    return { d: s.dungeons[e.dungeonId], e: s.expedition! }
  }
  const step = (fn: (dd: DungeonState, ee: Expedition) => StepResult, after?: (r: StepResult) => void) => {
    try {
      const { d: dd, e: ee } = fresh()
      const r = fn(dd, ee)
      commit(r.dungeon, r.expedition, r.turns)
      after?.(r)
      if (r.expedition.roomId) setViewLevel(null)
    } catch (err) {
      setError((err as Error).message)
    }
  }
  const log = (...lines: string[]) => {
    const { d: dd, e: ee } = fresh()
    commit(dd, { ...ee, log: [...ee.log, ...lines] })
  }
  const roll = (key: string, target = dc) => resolveRoll({ roll: findRoll(key)!, modifiers: actions?.rollModifiers(key) ?? [], dc: target })
  const hurt = (dice: string) => {
    const r = rollDice(threatDice(dice, T))
    const pts = shDamagePoints(r?.total ?? 0)
    return `${r?.dice ?? dice} (${r?.total ?? 0}) → ${actions?.damage(pts) ?? `${pts} damage`}`
  }

  // ---- ending the expedition
  const markWorldComplete = (w: WorldState, dungeon: DungeonState): WorldState => {
    if (!dungeon.complete) return w
    const wh = w.hexes[dungeon.id]
    return wh?.f ? { ...w, hexes: { ...w.hexes, [dungeon.id]: { ...wh, f: { ...wh.f, complete: true } } } } : w
  }
  const leave = (how: string, toSettlement: boolean) => {
    const { d: dd } = fresh()
    const out = leaveDungeon(dd)
    if (out.xp > 0) actions?.addXp(out.xp)
    let where = ''
    updateWorld((w) => {
      let next = markWorldComplete(w, out.dungeon)
      if (toSettlement) {
        const s = nearestSettlement(next)
        if (s) {
          next = { ...next, hero: s.hex, prevHex: null }
          where = ` You arrive at ${s.feature.name}.`
        }
      }
      return next
    })
    commit(out.dungeon, null)
    endAdventure({ completed: true, destination: { kind: 'stay' } })
    setError(`${how} ${out.log}${where}`)
  }
  const die = (why: string) => {
    actions?.setHp(0)
    const { d: dd } = fresh()
    commit(dd, null)
    endAdventure({ completed: false })
    setError(`${why} You died in ${dd.name}.`)
  }

  // ---- hazards
  const hazard = room?.contents?.hazard
  const onHazardSave = (saveKey: string) => {
    const now = fresh()
    const h = findRoom(now.d, now.e.roomId)?.contents?.hazard
    if (!h || h.resolved) return
    const r = roll(saveKey)
    const line = `${h.name}: ${describeRoll(r)}.`
    if (r.success) return applyHazard(true, `${line} You avoid it.`)
    if (!h.damage) {
      log(`${line} Save or die: Defy Death, or perish.`)
      setPendingDeath(true)
      return
    }
    applyHazard(false, `${line} ${hurt(h.damage)}`)
  }
  const applyHazard = (saved: boolean, line: string) => {
    const { d: dd, e: ee } = fresh()
    const r = resolveHazard(dd, ee, saved, line)
    commit(r.dungeon, r.expedition)
    setPendingDeath(false)
  }

  // ---- encounters
  const enc: RoomEncounter | null = e.wandering && !e.wandering.resolved ? e.wandering : (room?.contents?.encounter ?? null)
  const encWhich: 'room' | 'wandering' = e.wandering && !e.wandering.resolved ? 'wandering' : 'room'
  const startFight = (surprise: 'hero' | 'enemies' | 'none') => setFight({ which: encWhich, surprise, open: true })
  const perception = () => {
    const r = roll('perception_roll')
    log(`Perception: ${describeRoll(r)}.${r.success ? ' You see through it.' : ' It takes you by surprise!'}`)
    startFight(r.success ? 'none' : 'enemies')
  }
  const meet = () => {
    if (!enc) return
    const npcs = enc.npcs.map((name) => {
      const p = generateProfile(uneTables(), { rLevel: null }).profile
      return createNpc(name, locationId, undefined, { profile: p, notes: `Met in ${d.name}, room ${room?.n ?? '?'}: ${enc.text}` })
    })
    if (npcs.length) addNpcs(npcs)
    const { d: dd, e: ee } = fresh()
    const r = encounterDone(dd, ee, encWhich, 'talked')
    commit(r.dungeon, { ...r.expedition, log: [...r.expedition.log, `You meet ${enc.npcs.join(', ')} (added to the NPC list).`] })
  }
  const fightDone = (outcome: 'won' | 'lost', summary: string) => {
    const which = fight?.which ?? 'room'
    setFight(null)
    if (outcome === 'lost') {
      const { d: dd } = fresh()
      commit(dd, null)
      endAdventure({ completed: false })
      setError(`${summary} You were defeated in ${dd.name}.`)
      return
    }
    const { d: dd, e: ee } = fresh()
    const wasUnique = which === 'room' && !!findRoom(dd, ee.roomId)?.contents?.encounter?.unique
    const r = encounterDone(dd, ee, which, 'won')
    // The foes' treasure is rolled now (rules/treasure.ts) and goes on the sheet.
    const lootLog = r.loot.flatMap((code) => actions?.gainTreasure(code) ?? [`Treasure: ${code}.`])
    const dungeon = wasUnique ? { ...r.dungeon, bossSurprise: false } : r.dungeon
    commit(dungeon, {
      ...r.expedition,
      log: [...r.expedition.log, summary, ...(lootLog.length ? ['Loot:', ...lootLog] : [])],
    })
  }

  // ---- treasure
  const treasure = room?.contents?.treasure
  const take = () =>
    step(
      (dd, ee) => takeTreasure(dd, ee, ctx()),
      (r) => {
        const res = r as StepResult & { codes?: string[] }
        const lines = (res.codes ?? []).flatMap((c) => actions?.gainTreasure(c) ?? [`Treasure: ${c}.`])
        if (lines.length) log(...lines)
      },
    )

  // ---- features
  const feature = room?.contents?.feature
  const examine = () => {
    if (!room || !feature) return
    const { d: start, e: ee } = fresh()
    let dd = updateRoom(start, room.id, (r) => ({ ...r, contents: { ...r.contents!, feature: { ...feature, examined: true } } }))
    let exp: Expedition = ee
    let turns = 0
    const lines: string[] = [`You examine it: ${feature.specific.text}. ${feature.second.text}`]
    const sctx = { data, threat: T, heroLevel: actions?.combatProfile().level ?? 1, rng: Math.random }
    const setEncounter = (enc2: RoomEncounter | null) => {
      if (!enc2) return
      dd = updateRoom(dd, room.id, (r) => ({ ...r, contents: { ...r.contents!, encounter: r.contents!.encounter && !r.contents!.encounter.resolved ? r.contents!.encounter : enc2 } }))
      lines.push(enc2.text)
    }
    if (feature.nature.spawn === 'npc') {
      const p = generateProfile(uneTables(), { rLevel: null }).profile
      addNpcs([createNpc(profileTitle(p), locationId, undefined, { profile: p, notes: `${feature.specific.text}. ${feature.second.text}` })])
      lines.push('They are added to the NPC list.')
    } else if (feature.nature.spawn === 'terrain_monster') setEncounter(intruderEncounter(dd, sctx))
    const mechanics = [feature.second.mechanic, feature.specific.mechanic].filter((m): m is Mechanic => !!m)
    for (const m of mechanics) {
      switch (m.type) {
        case 'boss_surprise':
          dd = { ...dd, bossSurprise: true }
          lines.push('You will have a free surprise round against the boss.')
          break
        case 'hazard':
          dd = updateRoom(dd, room.id, (r) => ({ ...r, contents: { ...r.contents!, hazard: { ...hazardOfKind((['entry', 'object', 'environment'] as const)[rollDie(3) - 1]) } } }))
          lines.push('It endangers you: a hazard!')
          break
        case 'save_or_die':
          dd = updateRoom(dd, room.id, (r) => ({ ...r, contents: { ...r.contents!, hazard: hazardOfKind('lethal') } }))
          lines.push('It is poisonous: save or die!')
          break
        case 'random_spell': {
          const list = allSpells()
          const s = list[rollDie(list.length) - 1]
          lines.push(`It casts ${s.name} on you (apply it as the DM).`)
          break
        }
        case 'map_clue': {
          const ok = m.check ? roll('investigation_roll') : null
          if (ok) lines.push(`Making sense of it: ${describeRoll(ok)}.`)
          if (!ok || ok.success) {
            exp = { ...exp, mapClue: true }
            lines.push('It shows where something is kept: treasure in the next room is found without searching.')
          }
          break
        }
        case 'lair':
          setEncounter(lairEncounter(dd, sctx))
          break
        case 'snare': {
          const n = rollDie(4)
          lines.push(`It snares you for 1d4 (${n}) turns.`)
          const r = passTurns(dd, exp, n, ctx())
          dd = r.dungeon
          exp = r.expedition
          turns += n
          lines.push(...r.log)
          break
        }
        case 'valuable': {
          const v = rollDice(threatDice('Td6', T))
          const cp = (v?.total ?? 1) * 10000
          const fake = typeof m.worthless_chance === 'number' && rollDie(100) <= m.worthless_chance
          if (fake) lines.push(`It looks worth ${formatMoney(cp)}, but it is a fake.`)
          else {
            actions?.gainTreasure(`object worth ${formatMoney(cp)}${m.heavy ? ' (heavy)' : ''}`)
            lines.push(`It is worth ${formatMoney(cp)}${m.heavy ? ' and heavy' : ''}: you take it (see your valuables).`)
          }
          break
        }
        case 'secret_door':
        case 'new_place': {
          if (room.secret) {
            lines.push('Nothing more lies beyond.')
            break
          }
          const ok = m.check ? roll('investigation_roll') : null
          if (ok) lines.push(`Searching for the way: ${describeRoll(ok)}.`)
          if (ok && !ok.success) break
          const s = addSecretRoom(dd, room.id)
          if (s) {
            dd = s.dungeon
            lines.push(...s.log, `Room ${s.room.n} can be explored from here.`)
          }
          break
        }
        case 'extra_treasure_check': {
          const r = rollDie(10)
          if (r >= 8 && !dd.rooms.find((x) => x.id === room.id)?.contents?.treasure) {
            const t = rollTreasure(T, false, false)
            if (t.treasure) dd = updateRoom(dd, room.id, (x) => ({ ...x, contents: { ...x.contents!, treasure: t.treasure } }))
            lines.push(`Treasure check d10 (${r}): ${t.log}`)
          } else lines.push(`Treasure check d10 (${r}): nothing more.`)
          break
        }
        case 'weak_floor': {
          const r = roll('acrobatics_roll')
          lines.push(`Rotten floor: ${describeRoll(r)}.${r.success ? '' : ` ${hurt(typeof m.damage === 'string' ? m.damage : 'Td4')}`}`)
          break
        }
        case 'magic_scroll': {
          if (rollDie(100) <= (typeof m.chance === 'number' ? m.chance : 10)) {
            const list = scrollSpells()
            const s = list[rollDie(list.length) - 1]
            actions?.addScroll(s.key)
            lines.push(`It is a magic scroll: ${s.name}!`)
          } else lines.push('It is not magical.')
          break
        }
        case 'blocks_exit':
          lines.push('It blocks a way on (clearing it would take 1d4 noisy turns).')
          break
        case 'collapse':
          lines.push('It holds the roof up: breaking it would bring down 1d6 locations.')
          break
        default:
          break
      }
    }
    commit(dd, { ...exp, log: [...exp.log, ...lines] }, turns)
  }
  const breakSupport = () => {
    if (!room || !window.confirm('Break it? 1d6 nearby locations collapse (impassable, their contents lost).')) return
    const n = rollDie(6)
    const { d: dd, e: ee } = fresh()
    const c = collapseNear(dd, room.id, n)
    commit(c.dungeon, { ...ee, log: [...ee.log, `You break it: 1d6 (${n}). ${c.log}`] })
  }
  const clearBlock = () => {
    const n = rollDie(4)
    step((dd, ee) => {
      // Noisy: a wandering check every turn.
      let r: StepResult = { dungeon: dd, expedition: ee, turns: 0, log: [] }
      for (let k = 0; k < n; k++) {
        const s = passTurns(r.dungeon, { ...r.expedition, sinceCheck: Math.max(0, r.dungeon.noise - 1) }, 1, ctx())
        r = { ...s, turns: r.turns + 1, log: [...r.log, ...s.log] }
      }
      const lines = [`You clear the way: 1d4 (${n}) noisy turns.`, ...r.log]
      return { ...r, expedition: { ...r.expedition, log: [...r.expedition.log, ...lines] } }
    })
  }

  // ---- magic
  const spend = (keys: string[]) => actions?.spendSpell(keys) ?? null
  const can = (keys: string[]) => !!actions?.canSpendSpell(keys)
  const castMove = (keys: string[], range: number | null, name: string) => {
    if (!selected) return
    try {
      const { d: dd, e: ee } = fresh()
      const busy = busyProblem(dd, ee)
      if (busy) throw new Error(busy)
      const next = magicMove(dd, ee, selected, range, name)
      const used = spend(keys)
      if (!used) throw new Error(`You have no ${name} ready (a prepared spell or a scroll).`)
      commit(dd, { ...next, log: [...next.log, used] })
      setViewLevel(null)
    } catch (err) {
      setError((err as Error).message)
    }
  }
  const escape = () => {
    const keys = ['teleport', 'word_of_recall']
    if (!window.confirm('Leave by magic (Teleport or Word of Recall) to the nearest settlement?')) return
    const used = spend(keys)
    if (!used) return setError('You have no Teleport or Word of Recall ready.')
    leave(used, true)
  }

  // ---- derived
  const busy = busyProblem(d, e)
  const canExploreNew = !exploreProblem(d, room ?? null)
  const linkedUnexplored = unexploredNeighbours(d, room)
  const near = room ? roomsWithin(d, room, 2) : []
  const sel = findRoom(d, selected)
  const levels = levelsOf(d)
  const roomName = (r: DungeonRoom | undefined) =>
    r ? (r.typeKey ? (data.rooms.find((x) => x.key === r.typeKey)?.name ?? r.typeKey) : 'Unexplored') : ''

  return (
    <div className="dungeon">
      <header className="dungeon-head">
        <h3>{d.name}</h3>
        <span>
          {type?.name} ({category?.name}) · T {T} · {exploredCount(d)}/{totalLocations(d)} locations
          {d.wings.length > 1 ? ` in ${d.wings.length} wings` : ''} · turn {e.turns} · wandering check every {d.noise}
        </span>
        <span className="dungeon-denizens">
          Denizens: {d.denizens.map((k) => data.denizens.find((x) => x.key === k)?.name ?? k).join(', ')}
          {data.denizenOrigin === 'placeholder' ? ' (placeholder table)' : ''}
        </span>
      </header>

      <div className="dungeon-body">
        <DungeonMap
          d={d}
          level={level}
          heroRoom={room?.id ?? null}
          selected={selected}
          onSelect={(id) => setSelected(id === selected ? null : id)}
          nameOf={roomName}
        />
        <nav className="dungeon-levels" aria-label="Levels">
          {levels.map((l) => (
            <button
              key={l}
              type="button"
              className={l === level ? 'on' : undefined}
              aria-pressed={l === level}
              onClick={() => setViewLevel(l)}
              title={`Show level ${l}`}
            >
              {l > 0 ? `+${l}` : l}
              {room?.level === l ? ' ●' : ''}
            </button>
          ))}
        </nav>

        <section className="dungeon-room">
          <h4>{room ? `Room ${room.n}: ${roomName(room)}` : 'At the entrance'}</h4>
          {room?.dead && <p>A dead room: nothing is left here.</p>}
          {room?.contents?.goal && <p className="dungeon-goal">The goal of this dungeon is here!</p>}

          {hazard && hazard.active && !hazard.resolved && (
            <HazardBox hazard={hazard} dc={dc} onSave={onHazardSave} pendingDeath={pendingDeath} onDefied={(ok, l) => (ok ? applyHazard(true, l) : die(l))} onPerish={() => die(`${hazard.name}.`)} />
          )}

          {enc && !enc.resolved && (
            <div className="dungeon-box">
              <strong>{encWhich === 'wandering' ? 'Wandering encounter' : enc.unique ? 'The master of this place' : 'Encounter'}</strong>
              <p>{enc.text}</p>
              {enc.groups.length > 0 && (
                <ul>
                  {enc.groups.map((g, i) => (
                    <li key={i}>
                      {g.monsters.length} × {g.label} (HD {g.monsters[0]?.hitDice}, AC {g.monsters[0]?.armorClass})
                      {g.abilities.length ? `, ${g.abilities.join(', ')}` : ''}
                    </li>
                  ))}
                </ul>
              )}
              {enc.kind === 'fight' ? (
                enc.perception ? (
                  <button type="button" onClick={perception}>
                    Perception check (vs {dc}), then fight
                  </button>
                ) : (
                  <button type="button" onClick={() => startFight(enc.unique && d.bossSurprise ? 'hero' : 'none')}>
                    Fight{enc.unique && d.bossSurprise ? ' (you have surprise)' : ''}
                  </button>
                )
              ) : (
                <button type="button" onClick={meet}>
                  Meet them (add as NPCs)
                </button>
              )}
            </div>
          )}

          {treasure && !treasure.taken && (
            <div className="dungeon-box">
              <strong>Treasure</strong>
              {treasure.hidden ? (
                <p>Something may be hidden here (search the room: 1 turn).</p>
              ) : (
                <>
                  <p>{treasure.text}</p>
                  <button type="button" onClick={take} disabled={!!busy}>
                    Take it{treasure.gatherTurns ? ` (${treasure.gatherTurns} turns)` : ''}
                  </button>
                </>
              )}
            </div>
          )}

          {feature && <FeatureBox feature={feature} onExamine={examine} onBreak={breakSupport} onClear={clearBlock} busy={!!busy} />}

          <div className="dungeon-actions">
            <button type="button" disabled={!!busy || !canExploreNew} title={busy ?? exploreProblem(d, room ?? null) ?? '1 turn'} onClick={() => step((dd, ee) => explore(dd, ee, ctx()))}>
              Explore a new room
            </button>
            {linkedUnexplored.map((r) => (
              <button key={r.id} type="button" disabled={!!busy} title="1 turn" onClick={() => step((dd, ee) => explore(dd, ee, ctx(), r.id))}>
                Explore room {r.n}
                {r.dead ? ' again' : r.secret ? ' (hidden)' : ''}
              </button>
            ))}
            <button
              type="button"
              disabled={!!busy || !sel || !near.some((r) => r.id === sel.id)}
              title={sel ? (near.some((r) => r.id === sel.id) ? '1 turn' : 'Pick an explored room at most 2 rooms away') : 'Pick a room on the map'}
              onClick={() => sel && step((dd, ee) => moveTo(dd, ee, sel.id, ctx()))}
            >
              Go to {sel ? `room ${sel.n}` : 'the picked room'}
            </button>
            <button type="button" disabled={!!busy || !room} title="1 turn" onClick={() => step((dd, ee) => search(dd, ee, ctx()))}>
              Search
            </button>
            <button
              type="button"
              disabled={!!busy || !e.firstAid}
              title={e.firstAid ? '1 turn: heals as a potion of healing' : 'Once after each fight'}
              onClick={() => step((dd, ee) => firstAid(dd, ee, ctx()), (r) => log(actions?.heal((r as StepResult & { healed: number }).healed) ?? ''))}
            >
              First aid
            </button>
            <button
              type="button"
              disabled={!!busy || !canWalkOut(d, e)}
              title={canWalkOut(d, e) ? 'Walk out of the entrance' : 'Only from the entrance (room 1)'}
              onClick={() => window.confirm('Leave the dungeon?') && leave('You walk out.', false)}
            >
              Leave the dungeon
            </button>
          </div>
          <div className="dungeon-actions dungeon-magic">
            <span>Magic (no turn):</span>
            <button type="button" disabled={!sel || !can(['misty_step'])} onClick={() => castMove(['misty_step'], 1, 'Misty Step')} title="To an explored room 1 room away">
              Misty Step
            </button>
            <button type="button" disabled={!sel || !can(['dimension_door'])} onClick={() => castMove(['dimension_door'], 2, 'Dimension Door')} title="To an explored room up to 2 rooms away">
              Dimension Door
            </button>
            <button type="button" disabled={!sel || !can(['teleport'])} onClick={() => castMove(['teleport'], null, 'Teleport')} title="To any explored room">
              Teleport (in)
            </button>
            <button type="button" disabled={!can(['teleport', 'word_of_recall'])} onClick={escape} title="Out of the dungeon, to the nearest settlement">
              Teleport / Recall out
            </button>
          </div>
          {busy && <p className="dungeon-busy">{busy}</p>}
          {error && <p className="dungeon-error">{error}</p>}
        </section>
      </div>

      <details className="dungeon-log" open>
        <summary>Log</summary>
        <ol>
          {e.log.slice(-60).map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ol>
      </details>

      {fight && enc && (
        <CombatWindow
          open={fight.open}
          onClose={() => setFight({ ...fight, open: false })}
          onResume={() => setFight((f) => (f ? { ...f, open: true } : f))}
          fightKey={`dungeon-${d.id}-${fight.which === 'wandering' ? 'w' : (room?.id ?? 'x')}-${e.turns}`}
          terrain="dungeon"
          threat={T}
          presetGroups={enc.groups.map((g) => ({ label: g.label, monsters: g.monsters, log: [] }))}
          presetSurprise={fight.surprise}
          presetMap={room ? roomBattleMap(d, room, category) : undefined}
          onFinish={(outcome, summary) => fightDone(outcome, summary)}
        />
      )}
      {fight && !fight.open && (
        <button type="button" className="dungeon-resume" onClick={() => setFight({ ...fight, open: true })}>
          Back to the fight
        </button>
      )}
    </div>
  )
}

function HazardBox({
  hazard,
  dc,
  onSave,
  pendingDeath,
  onDefied,
  onPerish,
}: {
  hazard: RoomHazard
  dc: number
  onSave: (key: string) => void
  pendingDeath: boolean
  onDefied: (survived: boolean, line: string) => void
  onPerish: () => void
}) {
  const [save, setSave] = useState(hazard.save)
  const when = hazard.trigger === 'treasure' ? ' (when you touch the treasure)' : hazard.trigger === 'feature' ? ' (when you touch the feature)' : ''
  return (
    <div className="dungeon-box dungeon-hazard">
      <strong>Hazard: {hazard.name}</strong>
      <p>
        {hazard.text}
        {when} Save vs {dc} or {hazard.damage ? `take ${hazard.damage}` : 'die'}
        {hazard.leave ? ' and fall back to the room you came from' : ''}.
      </p>
      {pendingDeath ? (
        <div>
          <DefyDeathButton what="certain death" onResult={(r) => onDefied(r.success, r.log)} />{' '}
          <button type="button" onClick={onPerish}>
            Perish
          </button>
        </div>
      ) : (
        <div>
          <select value={save} onChange={(ev) => setSave(ev.target.value)} aria-label="Save">
            {SAVES.map((k) => (
              <option key={k} value={k}>
                {saveName(k)}
              </option>
            ))}
          </select>{' '}
          <button type="button" onClick={() => onSave(save)}>
            Roll the save
          </button>
        </div>
      )}
    </div>
  )
}

function FeatureBox({
  feature,
  onExamine,
  onBreak,
  onClear,
  busy,
}: {
  feature: RoomFeature
  onExamine: () => void
  onBreak: () => void
  onClear: () => void
  busy: boolean
}) {
  const types = [feature.second.mechanic?.type, feature.specific.mechanic?.type]
  return (
    <div className="dungeon-box">
      <strong>Feature</strong>
      <p>
        {feature.nature.name}: {feature.specific.text}.{feature.examined ? ` ${feature.second.text}` : ''}
        {feature.wounded ? ' Badly hurt.' : ''}
      </p>
      {!feature.examined ? (
        <button type="button" onClick={onExamine} disabled={busy}>
          {feature.nature.kind === 'creature' ? 'Approach' : 'Examine'}
        </button>
      ) : (
        <>
          {types.includes('collapse') && (
            <button type="button" onClick={onBreak} disabled={busy}>
              Break it (collapse)
            </button>
          )}
          {types.includes('blocks_exit') && (
            <button type="button" onClick={onClear} disabled={busy}>
              Clear it (1d4 noisy turns)
            </button>
          )}
        </>
      )}
    </div>
  )
}

/** One level of the dungeon: rooms on the slot grid, corridors, stairs, the hero. */
function DungeonMap({
  d,
  level,
  heroRoom,
  selected,
  onSelect,
  nameOf,
}: {
  d: DungeonState
  level: number
  heroRoom: string | null
  selected: string | null
  onSelect: (id: string) => void
  nameOf: (r: DungeonRoom) => string
}) {
  const rooms = useMemo(() => d.rooms.filter((r) => r.level === level), [d.rooms, level])
  if (!rooms.length) return <div className="dungeon-map dungeon-map-empty">Nothing mapped yet: explore the first room.</div>
  const minX = Math.min(...rooms.map((r) => r.x))
  const minY = Math.min(...rooms.map((r) => r.y))
  const maxX = Math.max(...rooms.map((r) => r.x))
  const maxY = Math.max(...rooms.map((r) => r.y))
  const sx = (r: DungeonRoom) => PAD + ((r.x - minX) * SLOT_PITCH + r.rect.x) * SQ
  const sy = (r: DungeonRoom) => PAD + ((r.y - minY) * SLOT_PITCH + r.rect.y) * SQ
  const cx = (r: DungeonRoom) => sx(r) + (r.rect.w * SQ) / 2
  const cy = (r: DungeonRoom) => sy(r) + (r.rect.h * SQ) / 2
  const width = PAD * 2 + ((maxX - minX + 1) * SLOT_PITCH - 1) * SQ
  const height = PAD * 2 + ((maxY - minY + 1) * SLOT_PITCH - 1) * SQ
  const lines: { a: DungeonRoom; b: DungeonRoom }[] = []
  for (const r of rooms)
    for (const id of r.links) {
      const o = rooms.find((x) => x.id === id)
      if (o && r.n < o.n) lines.push({ a: r, b: o })
    }
  return (
    <div className="dungeon-map">
      <svg width={width} height={height} role="img" aria-label={`Dungeon level ${level}`}>
        <defs>
          <pattern id="dg-grid" width={SQ} height={SQ} patternUnits="userSpaceOnUse">
            <path d={`M ${SQ} 0 L 0 0 0 ${SQ}`} fill="none" stroke="rgba(90,74,56,0.25)" strokeWidth="1" />
          </pattern>
        </defs>
        {lines.map(({ a, b }, i) => (
          <line key={i} x1={cx(a)} y1={cy(a)} x2={cx(b)} y2={cy(b)} className="dg-corridor" />
        ))}
        {rooms.map((r) => (
          <g key={r.id} onClick={() => onSelect(r.id)} className="dg-room-g">
            <title>{`Room ${r.n}: ${nameOf(r)}${r.collapsed ? ' (collapsed)' : ''}`}</title>
            <rect
              x={sx(r)}
              y={sy(r)}
              width={r.rect.w * SQ}
              height={r.rect.h * SQ}
              className={`dg-room${r.explored ? '' : ' dg-unexplored'}${r.collapsed ? ' dg-collapsed' : ''}${r.id === selected ? ' dg-selected' : ''}${r.id === heroRoom ? ' dg-here' : ''}`}
            />
            <rect x={sx(r)} y={sy(r)} width={r.rect.w * SQ} height={r.rect.h * SQ} fill="url(#dg-grid)" pointerEvents="none" />
            <text x={sx(r) + 3} y={sy(r) + 11} className="dg-label">
              {r.n}
              {r.stairs.length ? ` ${r.stairs.map((s) => (s.way === 'up' ? '▲' : '▼')).join('')}` : ''}
            </text>
            {r.id === heroRoom && <circle cx={cx(r)} cy={cy(r) + 3} r={4} className="dg-hero" />}
          </g>
        ))}
      </svg>
    </div>
  )
}
