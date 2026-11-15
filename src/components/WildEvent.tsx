import { useState } from 'react'
import { useHeroActions } from '../game/HeroActionsContext'
import { usePlayer } from '../game/PlayerContext'
import { useWorld } from '../game/WorldContext'
import { rollDice } from '../rules/dice'
import { describeEffect, eventDifficulty, threatDice, type EventEffect, type RolledEvent } from '../rules/events'
import { FORAGED_FOOD_KEY } from '../rules/food'
import { shDamagePoints } from '../rules/healing'
import { forageDc } from '../rules/livingOffLand'
import { describeRoll, findRoll, resolveRoll, ROLLS } from '../rules/rolls'
import { findTerrain } from '../rules/terrains'
import { worldHex } from '../rules/world'
import { findGear } from '../rules/gear'
import { hullDamageTaken, shipCondition } from '../rules/shipState'

/** Rolls the hero can pick to evade an event or to make a save / check the DM chooses. */
const CHECKS = ROLLS.filter((r) => !r.attack)
const SAVES = ROLLS.filter((r) => r.key.endsWith('_save'))

/** Effects that wait for the player. */
const isInteractive = (e: EventEffect) =>
  e.type === 'choice' ||
  e.type === 'save_or' ||
  e.type === 'check_or' ||
  e.type === 'forage_or_damage' ||
  (e.type === 'encounter' && !!e.friendly)

export type EventCallbacks = {
  /** A fight: start the encounter (ambush: the monsters act first). */
  onEncounter: (opts: { ambush: boolean }) => void
  /** "Encounter if you move": the next move needs a stealth check. */
  onDangerIfMove: () => void
  /** Random or back moves to make now. */
  onMoves: (kind: 'random' | 'back', count: number) => void
  /** Days pass in place (can't move): food each day, hunger without it. Returns log lines. */
  onPassDays: (days: number) => string[]
  /** The ship sinks (`gearId`: the owned ship, null: the passage caravel). */
  onSinking: (gearId: string | null) => void
  /** Event done: its log lines. */
  onDone: (lines: string[]) => void
}

/**
 * One wilderness event: show it, let the hero try to evade it (a check of their choice vs 9 + ⌊T/2⌋), then
 * apply its effects in order. Choices, saves (the DM picks which) and checks wait for the player.
 */
export default function WildEvent({ event, threat, cb }: { event: RolledEvent; threat: number; cb: EventCallbacks }) {
  const heroActions = useHeroActions()
  const { addStatusEffect } = usePlayer()
  const { world, updateWorld } = useWorld()
  const dc = eventDifficulty(threat)
  const [stage, setStage] = useState<'evade' | 'effects'>('evade')
  const [queue, setQueue] = useState<EventEffect[]>(event.entry.effects)
  const [log, setLog] = useState<string[]>([event.log])
  const [evadeCheck, setEvadeCheck] = useState('athletics_roll')
  const [pickedRoll, setPickedRoll] = useState<string | null>(null)

  const roll = (key: string, extra = 0, target = dc) => {
    const def = findRoll(key)!
    const mods = [...(heroActions.current()?.rollModifiers(key) ?? []), ...(extra ? [{ source: 'event', amount: extra }] : [])]
    return resolveRoll({ roll: def, modifiers: mods, dc: target })
  }

  /** Applies one automatic effect; returns its log lines. */
  const apply = (e: EventEffect): string[] => {
    const a = heroActions.current()
    if (!a || !world) return []
    const day = Math.floor(world.day)
    switch (e.type) {
      case 'damage': {
        const r = rollDice(threatDice(e.dice, threat))
        const points = shDamagePoints(r?.total ?? 0)
        return [`${e.cause ? `${e.cause[0].toUpperCase()}${e.cause.slice(1)}: ` : ''}${r?.dice ?? e.dice} (${r?.total ?? 0}) → ${a.damage(points)}`]
      }
      case 'lose_food': {
        const n = rollDice(e.dice)?.total ?? 1
        const lost = a.eatFood(n)
        return [`${e.dice} (${n}): lost ${lost} day${lost === 1 ? '' : 's'} of food.`]
      }
      case 'lose_mount':
        return [a.loseRandomMount()]
      case 'lose_item':
        return [a.loseRandomItem()]
      case 'no_move': {
        const n = rollDice(e.days)?.total ?? (Number(e.days) || 1)
        return [`You can't move for ${n} day${n === 1 ? '' : 's'}.`, ...cb.onPassDays(n)]
      }
      case 'random_move':
      case 'back_move': {
        const n = e.type === 'back_move' ? 1 : (rollDice(e.moves)?.total ?? (Number(e.moves) || 1))
        cb.onMoves(e.type === 'back_move' ? 'back' : 'random', n)
        return [e.type === 'back_move' ? 'You must go back.' : `${n} random move${n === 1 ? '' : 's'}.`]
      }
      case 'blind':
      case 'status': {
        const key = e.type === 'blind' ? 'snow_blind' : e.effect
        const n = rollDice(e.days)?.total ?? (Number(e.days) || 1)
        addStatusEffect(key, 'wilderness', { origin: 'wilderness event', duration: { amount: n, unit: 'day' }, untilDay: day + n })
        return [`${key.replace(/_/g, ' ')} for ${n} day${n === 1 ? '' : 's'}.`]
      }
      case 'dungeon_feature': {
        const here = worldHex(world, world.hero)
        if (here?.f) return ['A tunnel leads underground, but this place already holds something else.']
        updateWorld((w) => {
          const key = `${w.hero.i},${w.hero.j}`
          const wh = w.hexes[key]
          if (!wh || wh.f) return w
          return { ...w, hexes: { ...w.hexes, [key]: { ...wh, f: { type: 'dungeon', sub: 'dungeon_entrance', name: 'Dungeon entrance', details: [] } } } }
        })
        return ['A dungeon entrance is marked on the map here.']
      }
      case 'encounter':
        if (e.if_move) {
          cb.onDangerIfMove()
          return ['Danger lurks nearby: moving on means a stealth check.']
        }
        cb.onEncounter({ ambush: !!e.ambush })
        return [e.ambush ? 'Ambush!' : 'An encounter!']
      case 'hull_damage': {
        const raw = rollDice(threatDice(e.dice, threat))?.total ?? 0
        const vessel = a.vessel()
        const owned = a.ship()
        if (!vessel) return ['(No ship: no hull to damage.)']
        if (vessel.name === 'Ship passage' || !owned) {
          // The passage's caravel (its stats from the BFRPG data).
          const caravel = findGear('caravel')?.ship
          const hardness = caravel?.hardness ?? 8
          const hp = caravel?.hullHp ?? 75
          const taken = hullDamageTaken(raw, hardness)
          const total = world.passageHullDamage + taken
          updateWorld((w) => ({ ...w, passageHullDamage: w.passageHullDamage + taken }))
          const cond = shipCondition(total, hp)
          if (cond === 'sunk') cb.onSinking(null)
          return [`Hull: ${e.dice} (${raw}) − hardness ${hardness} = ${taken} damage (caravel ${total} / ${hp}${cond === 'half_speed' ? ', half speed' : ''}).`]
        }
        const taken = hullDamageTaken(raw, owned.hardness)
        const total = owned.state.hullDamage + taken
        a.updateShip(owned.gearId, (st) => ({ ...st, hullDamage: st.hullDamage + taken }))
        const cond = shipCondition(total, owned.hullHp)
        if (cond === 'sunk') cb.onSinking(owned.gearId)
        return [
          `Hull: ${e.dice} (${raw}) − hardness ${owned.hardness} = ${taken} damage (${owned.name} ${total} / ${owned.hullHp}${
            cond === 'half_speed' ? ', half speed' : cond === 'sunk' ? ', sinking!' : ''
          }).`,
        ]
      }
      case 'ship_cargo': {
        const owned = a.ship()
        if (!owned) return ['(No hold of your own to lose.)']
        a.updateShip(owned.gearId, (st) => ({ ...st, cargoLossPct: Math.min(100, st.cargoLossPct + Math.abs(e.percent)) }))
        return [`${owned.name}: max cargo −${Math.abs(e.percent)}%.`]
      }
      case 'unresolved':
        return [`(No effect: ${e.reason}.)`]
      default:
        return []
    }
  }

  /** Runs automatic effects until one needs the player (or the queue is empty). */
  const run = (q: EventEffect[], lines: string[]) => {
    const out = [...lines]
    let rest = q
    while (rest.length && !isInteractive(rest[0])) {
      out.push(...apply(rest[0]))
      rest = rest.slice(1)
    }
    setQueue(rest)
    setLog(out)
    setPickedRoll(null)
    if (!rest.length) cb.onDone(out)
  }

  const evade = () => {
    const r = roll(evadeCheck)
    const line = `Evade: ${describeRoll(r)}.`
    if (r.success) {
      const out = [...log, line, 'You avoid it.']
      setLog(out)
      setQueue([])
      cb.onDone(out)
    } else {
      setStage('effects')
      run(queue, [...log, line])
    }
  }

  const head = queue[0]
  const resolveHead = (passed: boolean, line: string, then: EventEffect[] = []) =>
    run([...(passed ? [] : then), ...queue.slice(1)], [...log, line])

  return (
    <section className="wild-incident">
      <h4>Event</h4>
      <p>{event.entry.text}.</p>
      {stage === 'evade' && (
        <div>
          <label>
            Evade with{' '}
            <select value={evadeCheck} onChange={(e) => setEvadeCheck(e.target.value)}>
              {CHECKS.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>{' '}
          <button type="button" onClick={evade} title={`vs ${dc} (9 + ⌊T/2⌋)`}>
            Try to evade (vs {dc})
          </button>
          <button type="button" onClick={() => { setStage('effects'); run(queue, log) }}>
            Accept
          </button>
        </div>
      )}
      {stage === 'effects' && head?.type === 'choice' && (
        <div>
          {head.options.map((opt, n) => (
            <button key={n} type="button" onClick={() => run([...opt, ...queue.slice(1)], [...log, `You choose: ${opt.map(describeEffect).join(', ')}.`])}>
              {opt.map(describeEffect).join(', ')}
            </button>
          ))}
        </div>
      )}
      {stage === 'effects' && (head?.type === 'save_or' || head?.type === 'check_or') && (
        <div>
          <label>
            {head.type === 'save_or' ? 'Save (DM picks)' : 'Check'}{' '}
            <select
              value={pickedRoll ?? (head.type === 'check_or' ? (head.check ?? 'athletics_roll') : 'constitution_save')}
              onChange={(e) => setPickedRoll(e.target.value)}
            >
              {(head.type === 'save_or' ? SAVES : CHECKS).map((c) => (
                <option key={c.key} value={c.key}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>{' '}
          <button
            type="button"
            onClick={() => {
              const key = pickedRoll ?? (head.type === 'check_or' ? (head.check ?? 'athletics_roll') : 'constitution_save')
              const r = roll(key)
              resolveHead(!!r.success, `${describeRoll(r)}.`, head.then)
            }}
          >
            Roll (vs {dc})
          </button>
        </div>
      )}
      {stage === 'effects' && head?.type === 'forage_or_damage' && (
        <button
          type="button"
          onClick={() => {
            const t = world ? findTerrain(worldHex(world, world.hero)?.t ?? '') : undefined
            const r = roll('nature_roll', head.penalty, t ? (forageDc(t) ?? dc) : dc)
            resolveHead(!!r.success, `Forage: ${describeRoll(r)}.`, [{ type: 'damage', dice: head.dice, cause: head.cause }])
          }}
        >
          Forage{head.penalty ? ` (${head.penalty})` : ''} or suffer {head.cause}
        </button>
      )}
      {stage === 'effects' && head?.type === 'encounter' && head.friendly && (
        <button
          type="button"
          onClick={() => {
            const r = roll(head.check ?? 'charisma_check')
            const lines = [`${describeRoll(r)}.`]
            if (r.success && head.reward_food) {
              const n = rollDice(threatDice(head.reward_food, threat))?.total ?? 1
              heroActions.current()?.addFood(FORAGED_FOOD_KEY, n)
              lines.push(`They share ${n} day${n === 1 ? '' : 's'} of food.`)
            } else if (!r.success) lines.push('They keep to themselves.')
            run(queue.slice(1), [...log, ...lines])
          }}
        >
          Talk with them (charisma vs {dc})
        </button>
      )}
      <ul className="journey-log">
        {log.map((l, n) => (
          <li key={n}>{l}</li>
        ))}
      </ul>
    </section>
  )
}
