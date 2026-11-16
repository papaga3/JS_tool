import { useEffect, useState } from 'react'
import { useWorld } from '../game/WorldContext'
import { useHeroActions } from '../game/HeroActionsContext'
import { useAdventure } from '../game/AdventureContext'
import { usePlayer } from '../game/PlayerContext'
import { expireStatusEffects, foragingBlocked } from '../game/player'
import { wildernessEvents } from '../data/wildernessEvents'
import { wildernessData } from '../data/wildernessData'
import { eventDifficulty, rollEvent, type RolledEvent } from '../rules/events'
import { hostsUrbanAdventures, rollFeature, type NewFeature } from '../rules/features'
import { foodDays, FORAGED_FOOD_KEY } from '../rules/food'
import { hexDistance, hexKey, hexNeighbors, ORIGIN, sameHex, type Hex } from '../rules/hex'
import { applyThresholds, rollHexChecks, travellerSettlementHex } from '../rules/hexChecks'
import { bestAttack, fish, foodMethods, forage, hunt, hungerDamage, type FoodMethod } from '../rules/livingOffLand'
import { describeRoll, findRoll, resolveRoll } from '../rules/rolls'
import { findTerrain } from '../rules/terrains'
import {
  daysCrossed,
  describeDay,
  enterCost,
  findRoute,
  foodLastsUntil,
  isTownHex,
  passDays,
  restOfDay,
  routeFood,
  seasonOf,
  stepTo,
  type TravelOptions,
  WILD_REST_DAYS,
  WILD_REST_FOOD,
} from '../rules/travel'
import { rollEncounter, rollEncounterDistance } from '../rules/wildEncounter'
import { knownHexes, revealAroundHero, worldHex, type WorldState } from '../rules/world'
import WildEncounter, { type WildEncounterData } from './WildEncounter'
import WildEvent from './WildEvent'
import FeatureHere from './FeatureHere'
import ShipPanel from './ShipPanel'
import { isCoastal } from '../rules/shopStock'

/** Milliseconds between steps while the hero walks a route. */
const STEP_MS = 220
const LOG_LINES = 14

type Journey = { path: Hex[]; index: number; hungerAccepted: boolean; destination: Hex }

type Incident =
  | { id: string; kind: 'encounter'; data: WildEncounterData }
  | { id: string; kind: 'event'; event: RolledEvent }
  | { id: string; kind: 'feature'; found: NewFeature }
  | { id: string; kind: 'traveller' }
  | { id: string; kind: 'sinking'; gearId: string | null; failed?: boolean }

const METHOD_LABELS: Record<FoodMethod, string> = { forage: 'Forage', hunt: 'Hunt', fish: 'Fish' }

/**
 * Travel on the world map (DESIGN_NOTES "Travel", "Food", "Entering a hex", "Events"): plan a route to the
 * selected hex and walk it hex by hex (food at each new day, hunger without it). Every hex entered rolls the
 * encounter, event, feature and traveller checks; encounters and events stop the journey, a new feature asks.
 * The hero can stop at any time, wait for tomorrow, and forage / hunt / fish once a day.
 */
export default function JourneyPanel({ selected }: { selected: Hex | null }) {
  const { world, updateWorld } = useWorld()
  const heroActions = useHeroActions()
  const { state: adventureState, registerCity, endAdventure, moveToCity } = useAdventure()
  const { player, updatePlayer } = usePlayer()
  const [journey, setJourney] = useState<Journey | null>(null)
  const [lastDestination, setLastDestination] = useState<Hex | null>(null)
  const [foodOut, setFoodOut] = useState(false)
  const [incidents, setIncidents] = useState<Incident[]>([])
  const [dangerOnMove, setDangerOnMove] = useState(false)
  const [pendingMoves, setPendingMoves] = useState<{ kind: 'random' | 'back'; count: number } | null>(null)
  const [log, setLog] = useState<string[]>([])
  const addLog = (...lines: string[]) => setLog((l) => [...lines.filter(Boolean).reverse(), ...l].slice(0, LOG_LINES))

  const adventure = adventureState.current
  const wild = adventure?.type === 'wilderness'
  const actions = heroActions.current()
  const threat = adventure?.threat ?? actions?.combatProfile().level ?? 1
  const options: TravelOptions = {
    landSpeed: actions?.travelSpeed() ?? 0,
    speedModifier: actions?.speedModifier() ?? 0,
    vessel: actions?.vessel() ?? null,
  }
  const food = actions ? foodDays(actions.food()) : 0
  const busy = incidents.length > 0

  /** Eats `days` of food; each missing day is 1d6 hunger damage (SH table). Returns log lines. */
  const eatOrStarve = (days: number): string[] => {
    const a = heroActions.current()
    if (!a || days <= 0) return []
    const eaten = a.eatFood(days)
    const lines: string[] = []
    if (eaten) lines.push(`Ate ${eaten} day${eaten === 1 ? '' : 's'} of food.`)
    let total = 0
    for (let d = eaten; d < days; d++) {
      const h = hungerDamage()
      lines.push(h.log)
      total += h.points
    }
    if (total) lines.push(a.damage(total))
    return lines
  }

  const queue = (...items: Incident[]) => setIncidents((list) => [...list, ...items])
  const newId = () => crypto.randomUUID()

  /** An encounter in the hero's hex (null and a log line if nothing lives there). */
  const makeEncounter = (w: WorldState, h: Hex, opts: { ambush?: boolean; hoard?: number } = {}): Incident | null => {
    const terrain = worldHex(w, h)?.t ?? 'plains'
    const group = rollEncounter(terrain, threat, undefined, opts.hoard)
    if (!group) {
      addLog('Nothing that lives here comes your way.')
      return null
    }
    const d = rollEncounterDistance()
    return {
      id: newId(),
      kind: 'encounter',
      data: { id: newId(), group, distanceFt: d.feet, distanceLog: d.log, ambush: !!opts.ambush, terrain },
    }
  }

  /** Puts a rolled feature on a hex; settlements from village up become cities. */
  const placeFeature = (w: WorldState, h: Hex, nf: NewFeature): WorldState => {
    const key = hexKey(h)
    const wh = w.hexes[key]
    if (!wh) return w
    let f = nf.feature
    if (f.type === 'settlement' && hostsUrbanAdventures(f.size)) {
      const id = crypto.randomUUID()
      registerCity({ id, name: f.name, baseHeat: nf.mood?.baseHeat ?? 0 })
      f = { ...f, cityId: id }
    }
    return { ...w, hexes: { ...w.hexes, [key]: { ...wh, f } } }
  }
  const takenNames = () => adventureState.cities.map((c) => c.name)

  /**
   * Enters a hex: food for any day that starts, the clock, the reveal radius, then (on a wilderness
   * adventure) the hex checks. Returns true if the journey must stop.
   */
  const enterHex = (next: Hex, cost: number): boolean => {
    if (!world) return true
    const need = isTownHex(world, next) ? 0 : daysCrossed(world.day, cost)
    const lines = eatOrStarve(need)
    let w = revealAroundHero(stepTo(world, next, cost))
    // A fresh caravel for each passage: back on land, the old one's damage is gone.
    if (findTerrain(worldHex(w, next)?.t ?? '')?.setting !== 'water' && w.passageHullDamage) w = { ...w, passageHullDamage: 0 }
    let stop = false
    const found: Incident[] = []
    if (wild) {
      const checks = rollHexChecks(w, next)
      w = applyThresholds(w, checks)
      lines.push(...checks.log)
      if (checks.feature) {
        const nf = rollFeature(wildernessData(), w, next, { takenNames: takenNames() })
        w = placeFeature(w, next, nf)
        lines.push(nf.log)
        found.push({ id: newId(), kind: 'feature', found: nf })
      }
      if (checks.encounter) {
        const enc = makeEncounter(w, next)
        if (enc) {
          found.push(enc)
          stop = true
        }
      }
      if (checks.event) {
        const t = findTerrain(worldHex(w, next)?.t ?? '')
        found.push({ id: newId(), kind: 'event', event: rollEvent(wildernessEvents(), seasonOf(w.day), t?.world?.eventGroup ?? 'plains') })
        stop = true
      }
      if (checks.traveller) found.push({ id: newId(), kind: 'traveller' })
    }
    updateWorld(() => w)
    updatePlayer((p) => expireStatusEffects(p, w.day))
    const wh = worldHex(w, next)
    addLog(...lines, `Entered ${wh?.f ? wh.f.name : (findTerrain(wh?.t ?? '')?.name ?? 'a hex')}.`)
    if (found.length) queue(...found)
    return stop
  }

  /** Before moving on: "encounter if you move" needs a stealth check. Returns false if a fight starts. */
  const sneakPast = (): boolean => {
    if (!dangerOnMove || !world) return true
    setDangerOnMove(false)
    const r = resolveRoll({
      roll: findRoll('stealth_roll')!,
      modifiers: heroActions.current()?.rollModifiers('stealth_roll') ?? [],
      dc: eventDifficulty(threat),
    })
    addLog(`Sneaking away: ${describeRoll(r)}.`)
    if (r.success) return true
    const enc = makeEncounter(world, world.hero)
    if (enc) queue(enc)
    return !enc
  }

  // Walk the route one hex at a time. Dice are rolled here (a timer callback), never in a state updater.
  useEffect(() => {
    if (!journey || foodOut || busy || !world) return
    const timer = setTimeout(() => {
      const next = journey.path[journey.index]
      const cost = next ? enterCost(world, next, options) : null
      if (!next || cost === null) {
        addLog('You can go no further this way.')
        setJourney(null)
        return
      }
      const need = isTownHex(world, next) ? 0 : daysCrossed(world.day, cost)
      if (need > food && !journey.hungerAccepted) {
        setFoodOut(true)
        addLog('Your food has run out.')
        return
      }
      if (!sneakPast()) {
        setJourney(null)
        return
      }
      const stop = enterHex(next, cost)
      const done = journey.index + 1 >= journey.path.length
      if (done) addLog('You arrive.')
      setJourney(done || stop ? null : { ...journey, index: journey.index + 1 })
    }, STEP_MS)
    return () => clearTimeout(timer)
    // options/food are read fresh each render; the step re-runs when the journey or world changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [journey, foodOut, busy, world])

  // Forced moves from events (random / back), one hex at a time once nothing else is pending.
  useEffect(() => {
    if (!pendingMoves || busy || journey || !world) return
    const timer = setTimeout(() => {
      const passable = (h: Hex) => enterCost(world, h, options) !== null
      const target =
        pendingMoves.kind === 'back' && world.prevHex && passable(world.prevHex)
          ? world.prevHex
          : (() => {
              const opts = hexNeighbors(world.hero).filter(passable)
              return opts.length ? opts[Math.floor(Math.random() * opts.length)] : null
            })()
      const left = pendingMoves.count - 1
      setPendingMoves(left > 0 ? { ...pendingMoves, count: left } : null)
      if (!target) {
        addLog('There is nowhere to go.')
        return
      }
      addLog(pendingMoves.kind === 'back' ? 'You turn back.' : 'You wander off course.')
      enterHex(target, enterCost(world, target, options) ?? 1)
    }, STEP_MS)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingMoves, busy, journey, world])

  if (!world) return null
  const hereHex = worldHex(world, world.hero)
  const hereTerrain = hereHex ? findTerrain(hereHex.t) : undefined
  const inTown = isTownHex(world, world.hero)
  const route =
    selected && !sameHex(selected, world.hero) && !journey && !busy ? findRoute(world, world.hero, selected, options) : null
  const needed = route ? routeFood(world, world.day, route, options) : 0
  const triedToday = world.foodAttemptDay === Math.floor(world.day)
  const blind = foragingBlocked(player)

  const start = (to: Hex, path: Hex[]) => {
    if (!path.length) return
    setFoodOut(false)
    setLastDestination(to)
    setJourney({ path, index: 0, hungerAccepted: false, destination: to })
  }
  const continueJourney = () => {
    if (!lastDestination) return
    const r = findRoute(world, world.hero, lastDestination, options)
    if (r?.path.length) start(lastDestination, r.path)
    else setLastDestination(null)
  }

  /** Passes whole days in place (wait, can't move): food each day outside a town. */
  const passInPlace = (days: number): string[] => {
    const need = inTown ? 0 : daysCrossed(world.day, days)
    const lines = eatOrStarve(need)
    const day = world.day + days
    updateWorld((w) => passDays(w, days))
    updatePlayer((p) => expireStatusEffects(p, day))
    return lines
  }

  const waitDay = () => addLog('You wait until the next morning.', ...passInPlace(restOfDay(world.day)))

  /** Rest in the wilderness (user): a full day and 2 food (1 extra), then a full rest (HP to max, spells). */
  const restHere = () => {
    const a = heroActions.current()
    if (!a || foodDays(a.food()) < WILD_REST_FOOD) return
    const eaten = eatOrStarve(WILD_REST_FOOD)
    const day = world.day + WILD_REST_DAYS
    updateWorld((w) => passDays(w, WILD_REST_DAYS))
    updatePlayer((p) => expireStatusEffects(p, day))
    addLog('You make camp and rest for a day.', ...eaten, a.rest())
  }

  const seekFood = (method: FoodMethod) => {
    const a = heroActions.current()
    if (!a || !hereTerrain) return
    const attempt =
      method === 'forage'
        ? forage(hereTerrain, a.rollModifiers('nature_roll'))
        : method === 'fish'
          ? fish(hereTerrain, a.rollModifiers('nature_roll'), a.rollModifiers('animal_handling_roll'))
          : hunt(hereTerrain, a.rollModifiers('investigation_roll'), bestAttack(a.combatProfile().attacks))
    if (attempt.food) a.addFood(FORAGED_FOOD_KEY, attempt.food)
    updateWorld((w: WorldState) => ({ ...w, foodAttemptDay: Math.floor(w.day) }))
    addLog(attempt.log)
  }

  const done = (id: string, lines: string[] = []) => {
    addLog(...lines)
    setIncidents((list) => list.filter((x) => x.id !== id))
  }

  const talkToTraveller = (id: string) => {
    const r = resolveRoll({
      roll: findRoll('charisma_check')!,
      modifiers: heroActions.current()?.rollModifiers('charisma_check') ?? [],
      dc: eventDifficulty(threat),
    })
    const lines = [`Traveller: ${describeRoll(r)}.`]
    const at = r.success ? travellerSettlementHex(world, world.hero) : null
    if (r.success && at) {
      const nf = rollFeature(wildernessData(), world, at, { type: 'settlement', takenNames: takenNames() })
      updateWorld((w) => placeFeature(w, at, nf))
      lines.push(`They tell you of a ${nf.feature.size} called ${nf.feature.name} nearby (${at.i}, ${at.j}).`)
    } else if (r.success) lines.push('They know of no settlement nearby.')
    else lines.push('They hurry on without a word.')
    done(id, lines)
  }

  const incident = incidents[0]
  const startTown = worldHex(world, ORIGIN)?.f

  // Sinking (user): an athletics save; success → the nearest land, failure → the adventure ends and the
  // player wakes up in the start town or ends the campaign. The ship (and its hold) is lost either way.
  const loseVessel = (gearId: string | null) => {
    if (gearId) heroActions.current()?.loseShip(gearId)
    else updateWorld((w) => ({ ...w, passageHullDamage: 0 }))
  }
  const swimForIt = (id: string, gearId: string | null) => {
    const r = resolveRoll({
      roll: findRoll('athletics_roll')!,
      modifiers: heroActions.current()?.rollModifiers('athletics_roll') ?? [],
      dc: eventDifficulty(threat),
    })
    loseVessel(gearId)
    setJourney(null)
    if (!r.success) {
      addLog(`Swim: ${describeRoll(r)}.`)
      setIncidents((list) => list.map((x) => (x.id === id ? { ...x, failed: true } : x)))
      return
    }
    const land = knownHexes(world)
      .filter((k) => findTerrain(k.data.t)?.setting !== 'water')
      .sort((a, b) => hexDistance(a.hex, world.hero) - hexDistance(b.hex, world.hero))[0]
    if (land) updateWorld((w) => revealAroundHero({ ...w, hero: land.hex, prevHex: w.hero }))
    done(id, [`Swim: ${describeRoll(r)}.`, land ? `You crawl ashore at (${land.hex.i}, ${land.hex.j}).` : 'You cling to wreckage.'])
  }
  const respawn = (id: string) => {
    if (adventureState.current) endAdventure({ completed: false })
    updateWorld((w) => ({ ...w, hero: ORIGIN, prevHex: null }))
    if (startTown?.cityId) moveToCity(startTown.cityId)
    setIncidents([])
    setPendingMoves(null)
    done(id, [`You wake up in ${startTown?.name ?? 'the start town'}.`])
  }
  const endCampaign = (id: string) => {
    if (!window.confirm('End the campaign? The hero is lost at sea (HP 0). Create a new character to play again.')) return
    if (adventureState.current) endAdventure({ completed: false })
    heroActions.current()?.setHp(0)
    setIncidents([])
    done(id, ['The campaign is over: the hero was lost at sea.'])
  }

  return (
    <section className="journey-panel">
      <h3>Journey</h3>
      <p className="world-coords">{describeDay(world.day)}</p>
      <p>
        Food: {food} day{food === 1 ? '' : 's'}
        {options.vessel ? ` · Vessel: ${options.vessel.name}` : ''}
        {options.landSpeed ? ` · Travel speed +${options.landSpeed}%` : ''}
        {wild ? ` · T ${threat}` : ''}
      </p>
      {wild && (
        <p className="world-coords">
          Event threshold {world.eventThreshold} · feature threshold {world.featureThreshold}
          {dangerOnMove ? ' · danger: moving on needs a stealth check' : ''}
        </p>
      )}

      {incident?.kind === 'encounter' && (
        <WildEncounter
          key={incident.id}
          data={incident.data}
          threat={threat}
          onDone={(lines) => done(incident.id, lines)}
        />
      )}
      {incident?.kind === 'event' && (
        <WildEvent
          key={incident.id}
          event={incident.event}
          threat={threat}
          cb={{
            onEncounter: ({ ambush }) => {
              const enc = makeEncounter(world, world.hero, { ambush })
              if (enc) setIncidents((list) => [list[0], enc, ...list.slice(1)])
            },
            onDangerIfMove: () => setDangerOnMove(true),
            onMoves: (kind, count) => setPendingMoves({ kind, count }),
            onPassDays: (n) => passInPlace(n),
            onSinking: (gearId) => setIncidents((list) => [list[0], { id: newId(), kind: 'sinking', gearId }, ...list.slice(1)]),
            onDone: (lines) => done(incident.id, lines),
          }}
        />
      )}
      {incident?.kind === 'feature' && (
        <section className="wild-incident">
          <h4>{incident.found.feature.name}</h4>
          <p>{incident.found.log}</p>
          {incident.found.feature.details.map((d, n) => (
            <p key={n} className="world-coords">
              {d}
            </p>
          ))}
          {journey ? (
            <>
              <button type="button" onClick={() => { setJourney(null); done(incident.id) }}>
                Stop here
              </button>
              <button type="button" onClick={() => done(incident.id)}>
                Keep going
              </button>
            </>
          ) : (
            <button type="button" onClick={() => done(incident.id)}>
              OK
            </button>
          )}
        </section>
      )}
      {incident?.kind === 'traveller' && (
        <section className="wild-incident">
          <h4>A traveller on the road</h4>
          <button type="button" onClick={() => talkToTraveller(incident.id)}>
            Ask about the way (charisma vs {eventDifficulty(threat)})
          </button>
          <button type="button" onClick={() => done(incident.id, ['You let the traveller pass.'])}>
            Pass by
          </button>
        </section>
      )}

      {incident?.kind === 'sinking' && (
        <section className="wild-incident">
          <h4>The ship is sinking!</h4>
          {!incident.failed ? (
            <button type="button" onClick={() => swimForIt(incident.id, incident.gearId)}>
              Swim for the shore (athletics vs {eventDifficulty(threat)})
            </button>
          ) : (
            <>
              <p>The sea takes you. This adventure is over.</p>
              <button type="button" onClick={() => respawn(incident.id)}>
                Wake up in {startTown?.name ?? 'the start town'}
              </button>
              <button type="button" onClick={() => endCampaign(incident.id)}>
                End the campaign
              </button>
            </>
          )}
        </section>
      )}

      {journey && !incident ? (
        <div className="journey-moving">
          <p>
            Travelling… hex {journey.index + 1} of {journey.path.length}
          </p>
          {foodOut ? (
            <>
              <p className="journey-warning">
                Your food has run out. Stay here to find food, or go on and face hunger (1d6 damage a day)?
              </p>
              <button type="button" onClick={() => { setJourney(null); setFoodOut(false) }}>
                Stay here
              </button>
              <button type="button" onClick={() => { setJourney({ ...journey, hungerAccepted: true }); setFoodOut(false) }}>
                Go on hungry
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setJourney(null)}>
              Stop here
            </button>
          )}
        </div>
      ) : !busy && !pendingMoves && selected && !sameHex(selected, world.hero) ? (
        !wild ? (
          <p className="journey-warning">Start a wilderness adventure to travel.</p>
        ) : route ? (
          <div className="journey-plan">
            <p>
              {route.path.length} hex{route.path.length === 1 ? '' : 'es'}, {route.days.toFixed(1)} days · food needed: {needed}
            </p>
            {needed > food ? (
              <>
                <p className="journey-warning">
                  Not enough food: it lasts {foodLastsUntil(world, world.day, route, options, food) + 1} of {route.path.length}{' '}
                  hexes. You will stop where it runs out.
                </p>
                <button type="button" onClick={() => start(selected, route.path)}>
                  Go anyway
                </button>
              </>
            ) : (
              <button type="button" onClick={() => start(selected, route.path)}>
                Travel here
              </button>
            )}
          </div>
        ) : (
          <p className="journey-warning">
            {world.hexes[hexKey(selected)] ? 'No way there (water needs a ship).' : 'Unknown land: pick a known hex.'}
          </p>
        )
      ) : null}

      {!journey && !busy && !pendingMoves && lastDestination && !sameHex(lastDestination, world.hero) && wild && (
        <button type="button" onClick={continueJourney}>
          Continue to ({lastDestination.i}, {lastDestination.j})
        </button>
      )}

      {!journey && !busy && !pendingMoves && actions?.ship() && (
        <ShipPanel
          aboard={hereTerrain?.setting === 'water' || (inTown && isCoastal(world, world.hero))}
          drydock={inTown && isCoastal(world, world.hero) && (hereHex?.f?.size === 'town' || hereHex?.f?.size === 'metropolis')}
          passDays={passInPlace}
          log={(...l) => addLog(...l)}
        />
      )}

      {!journey && !busy && !pendingMoves && hereHex?.f && (
        <FeatureHere
          threat={threat}
          cb={{
            encounter: (hoard) => {
              const enc = makeEncounter(world, world.hero, { hoard })
              if (enc) queue(enc)
            },
            passWholeDay: () => passInPlace(restOfDay(world.day)),
            log: (...lines) => addLog(...lines),
          }}
        />
      )}

      {!journey && !busy && !pendingMoves && (
        <div className="journey-camp">
          {!inTown && hereTerrain && (
            <div className="journey-food">
              {foodMethods(hereTerrain).map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={triedToday || blind}
                  title={blind ? "You can't see well enough." : triedToday ? 'One attempt a day (forage, hunt or fish).' : undefined}
                  onClick={() => seekFood(m)}
                >
                  {METHOD_LABELS[m]}
                </button>
              ))}
            </div>
          )}
          <button type="button" onClick={waitDay}>
            Wait until tomorrow
          </button>
          {!inTown && (
            <button
              type="button"
              disabled={food < WILD_REST_FOOD}
              title={
                food < WILD_REST_FOOD
                  ? `Resting needs ${WILD_REST_FOOD} days of food.`
                  : `Rest for a day: HP to max, spells readied (${WILD_REST_FOOD} food).`
              }
              onClick={restHere}
            >
              Rest (1 day, {WILD_REST_FOOD} food)
            </button>
          )}
        </div>
      )}

      {log.length > 0 && (
        <ul className="journey-log" aria-live="polite">
          {log.map((l, n) => (
            <li key={n}>{l}</li>
          ))}
        </ul>
      )}
    </section>
  )
}
