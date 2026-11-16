import { useState } from 'react'
import { useAdventure } from '../game/AdventureContext'
import { useHeroActions } from '../game/HeroActionsContext'
import { useWorld } from '../game/WorldContext'
import { wildernessData } from '../data/wildernessData'
import { createAdventure, newAdventureOptions } from '../rules/adventure'
import { rollDice, rollDie } from '../rules/dice'
import { eventDifficulty, threatDice } from '../rules/events'
import { contentFlavor, featureDef, INN_COST_CP } from '../rules/features'
import { LOOKOUT_RADIUS, RUIN_HOARDS, rollNatural, rollRuin } from '../rules/featureActions'
import { FORAGED_FOOD_KEY } from '../rules/food'
import { shDamagePoints } from '../rules/healing'
import { hexKey } from '../rules/hex'
import { formatMoney } from '../rules/money'
import { shopPotions } from '../rules/potions'
import { describeRoll, findRoll, resolveRoll } from '../rules/rolls'
import { scrollLevel, scrollSpells } from '../rules/scrolls'
import { isCoastal, shopStockFor } from '../rules/shopStock'
import { passDays, restOfDay, seasonIndex } from '../rules/travel'
import { generateTerrain, worldHex, type Feature, type WorldState } from '../rules/world'
import { useDungeons } from '../game/DungeonContext'
import { dungeonData } from '../data/dungeonData'
import { createDungeon, startExpedition } from '../rules/dungeon'
import { newExpedition } from '../rules/dungeonTurns'

/** Spell master DC: 12 + the spell's level (user). Town: up to level 3; metropolis: any. */
const spellMasterDc = (level: number) => 12 + level

export type HereCallbacks = {
  /** Queue an encounter here (with a fixed hoard level for ruin results). */
  encounter: (hoard?: number) => void
  /** The rest of the day passes (food, statuses). Returns log lines. */
  passWholeDay: () => string[]
  log: (...lines: string[]) => void
}

/**
 * What the hero can do with the feature in their own hex (DESIGN_NOTES "Features"): investigate a ruin,
 * explore a natural feature or a lived-in structure (once each, the whole day), rest at an inn, shop and
 * sell, search for a spell master (towns), or go into a dungeon (ends the wilderness adventure, +1 XP).
 */
export default function FeatureHere({ threat, cb }: { threat: number; cb: HereCallbacks }) {
  const { world, updateWorld } = useWorld()
  const heroActions = useHeroActions()
  const { state: adventureState, endAdventure, startAdventure } = useAdventure()
  const dungeons = useDungeons()
  const [spellKey, setSpellKey] = useState('')
  if (!world) return null
  const f = worldHex(world, world.hero)?.f
  if (!f) return null
  const def = featureDef(wildernessData(), f)
  const actions = heroActions.current()
  const dc = eventDifficulty(threat)
  const markUsed = () =>
    updateWorld((w: WorldState) => {
      const key = hexKey(w.hero)
      const wh = w.hexes[key]
      return wh?.f ? { ...w, hexes: { ...w.hexes, [key]: { ...wh, f: { ...wh.f, used: true } } } } : w
    })
  const roll = (key: string, target: number) =>
    resolveRoll({ roll: findRoll(key)!, modifiers: actions?.rollModifiers(key) ?? [], dc: target })
  const damage = (dice: string): string => {
    const r = rollDice(threatDice(dice, threat))
    const pts = shDamagePoints(r?.total ?? 0)
    return `${r?.dice ?? dice} (${r?.total ?? 0}) → ${actions?.damage(pts) ?? pts}`
  }
  // Treasure is rolled now (rules/treasure.ts) and goes on the sheet.
  const treasure = (code: string): string[] => actions?.gainTreasure(code) ?? [`Treasure: ${code}.`]

  // Ruins (and lived-in structures): d20 table.
  const investigate = () => {
    const { d20, result } = rollRuin()
    const lines = [`${f.type === 'ruin' ? 'Investigate' : 'Explore'}: d20 (${d20}).`]
    if (result === 'flavor') lines.push(contentFlavor(wildernessData(), f))
    else if (result === 'C1' || result === 'C4') lines.push('Treasure!', ...treasure(result))
    else if (result === 'trap') {
      const r = roll('dexterity_save', dc)
      lines.push(`A trap! ${describeRoll(r)}.`, ...(r.success ? ['You dodge it.'] : [damage('Td6')]))
    } else if (result === 'two_encounters') {
      lines.push('Two groups lurk here: two fights in a row.')
      cb.encounter()
      cb.encounter()
    } else {
      lines.push(`Something guards a hoard here (H${RUIN_HOARDS[result]}).`)
      cb.encounter(RUIN_HOARDS[result])
    }
    markUsed()
    cb.log(...lines, ...cb.passWholeDay())
  }

  // Natural features: d20 table.
  const explore = () => {
    const { d20, result } = rollNatural()
    const lines = [`Explore: d20 (${d20}).`]
    if (result === 'flavor') lines.push(contentFlavor(wildernessData(), f))
    else if (result === 'food') {
      const n = rollDice(threatDice('Td4', threat))?.total ?? 1
      actions?.addFood(FORAGED_FOOD_KEY, n)
      lines.push(`Rich pickings: +${n} days of food.`)
    } else if (result === 'rest') lines.push(`A sheltered spot. ${actions?.rest() ?? ''}`)
    else if (result === 'lookout') {
      updateWorld((w) => generateTerrain(w, w.hero, LOOKOUT_RADIUS))
      lines.push(`A lookout: you see the land for ${LOOKOUT_RADIUS} hexes around.`)
    } else if (result === 'hazard') {
      const save = def?.hazardSave ?? 'dexterity_save'
      const r = roll(save, dc)
      lines.push(`Danger! ${describeRoll(r)}.`, ...(r.success ? ['You escape unhurt.'] : [damage('Td6')]))
    } else if (result === 'lair') {
      lines.push('A lair!')
      cb.encounter()
    } else if (result === 'potion') {
      if (def?.gems) {
        const n = rollDice('1d3')?.total ?? 1
        lines.push(`You find ${n} costly gem${n === 1 ? '' : 's'}.`, ...treasure(`${n} costly gem${n === 1 ? '' : 's'}`))
      } else {
        const list = shopPotions()
        const p = list.length ? list[rollDie(list.length) - 1] : undefined
        if (p) {
          actions?.addPotion(p.key)
          lines.push(`You find herbs for a potion: ${p.name}.`)
        }
      }
    } else lines.push('Treasure!', ...treasure('C1'))
    markUsed()
    cb.log(...lines, ...cb.passWholeDay())
  }

  const innRest = (cost: number) => {
    if (!actions?.pay(cost)) {
      cb.log(`You can't pay ${formatMoney(cost)}.`)
      return
    }
    const rested = actions.rest()
    // A night at the inn: no food needed (it includes meals).
    updateWorld((w) => passDays(w, restOfDay(w.day)))
    cb.log(`A night at the inn (${formatMoney(cost)}). ${rested}`)
  }

  // A dungeon is rolled the first time it is entered and kept for later expeditions (DESIGN_NOTES "Dungeon
  // adventures"); its threat T is the dungeon's own (rolled with the hero's level then, fixed after).
  const goIntoDungeon = () => {
    const a = adventureState.current
    if (a?.type !== 'wilderness' || !actions || !world) return
    const id = hexKey(world.hero)
    const known = dungeons.latest().dungeons[id]
    if (
      !window.confirm(
        `Go into ${known ? 'the dungeon again' : 'the dungeon'}? This completes your wilderness adventure (+1 XP) and starts an expedition.`,
      )
    )
      return
    const heroLevel = actions.combatProfile().level
    const fresh = known ?? createDungeon({ id, name: f.name, terrain: worldHex(world, world.hero)?.t ?? 'dungeon', heroLevel }, dungeonData())
    const exp = startExpedition(fresh)
    actions.addXp(1)
    endAdventure({ completed: true, destination: { kind: 'stay' } })
    const adventure = { ...createAdventure('dungeon', newAdventureOptions(heroLevel), 'level', heroLevel), threat: exp.dungeon.threat.value, dungeonId: id }
    const rested = actions.rest()
    startAdventure(adventure)
    const intro = known ? exp.log : [...fresh.log, ...exp.log]
    dungeons.set({ dungeons: { ...dungeons.latest().dungeons, [id]: exp.dungeon }, expedition: newExpedition(id, intro) })
    cb.log('Wilderness adventure complete (+1 XP).', `You enter ${f.name} (threat T ${exp.dungeon.threat.value}). ${rested}`, 'Open the Dungeon tab to explore.')
  }

  const stock = shopStockFor(f, isCoastal(world, world.hero))
  const masterLevelCap = f.size === 'metropolis' ? 9 : 3
  const canSeekMaster = f.type === 'settlement' && (f.size === 'town' || f.size === 'metropolis')
  const usedMaster = world.spellMasterSeason === seasonIndex(world.day)
  const masterSpells = canSeekMaster
    ? scrollSpells()
        .filter((s) => scrollLevel(s) <= masterLevelCap && !actions?.spellMasterProblem(s.key))
        .sort((a, b) => scrollLevel(a) - scrollLevel(b) || a.name.localeCompare(b.name))
    : []
  const seekMaster = () => {
    const spell = masterSpells.find((s) => s.key === spellKey)
    if (!spell) return
    const target = spellMasterDc(scrollLevel(spell))
    const r = roll('charisma_check', target)
    updateWorld((w) => ({ ...w, spellMasterSeason: seasonIndex(w.day) }))
    if (r.success) actions?.learnSpell(spell.key)
    cb.log(`Spell master: ${describeRoll(r)}.`, r.success ? `You learn ${spell.name}.` : 'No one will teach you this season.')
  }

  const innCost = (x: Feature) => (x.inn === 'fancy' ? INN_COST_CP.fancy : INN_COST_CP.cheap)

  return (
    <section className="feature-here">
      <h4>Here: {f.name}</h4>
      <div>
        {f.type === 'ruin' && (
          <button type="button" disabled={f.used} onClick={investigate} title="Once only; takes the whole day">
            {f.used ? 'Investigated' : 'Investigate (whole day)'}
          </button>
        )}
        {f.type === 'structure' && def?.explore && (
          <button type="button" disabled={f.used} onClick={investigate} title="Once only; takes the whole day">
            {f.used ? 'Explored' : 'Explore (whole day)'}
          </button>
        )}
        {f.type === 'natural' && (
          <button type="button" disabled={f.used} onClick={explore} title="Once only; takes the whole day">
            {f.used ? 'Explored' : 'Explore (whole day)'}
          </button>
        )}
        {(f.sub === 'road_inn' || f.size === 'hamlet' || f.size === 'village') && (
          <button type="button" onClick={() => innRest(innCost(f))} title="A full rest; meals included">
            Rest at the inn ({formatMoney(innCost(f))})
          </button>
        )}
        {stock && actions && (
          <button type="button" onClick={() => actions.openShop(stock)}>
            Shop
          </button>
        )}
        {f.type === 'dungeon' && (
          <button
            type="button"
            disabled={adventureState.current?.type !== 'wilderness'}
            title={adventureState.current?.type !== 'wilderness' ? 'Only during a wilderness adventure' : undefined}
            onClick={goIntoDungeon}
          >
            Go into the dungeon
          </button>
        )}
      </div>
      {canSeekMaster && (
        <div className="feature-master">
          <label>
            Spell master:{' '}
            <select value={spellKey} onChange={(e) => setSpellKey(e.target.value)} disabled={usedMaster || !masterSpells.length}>
              <option value="">{masterSpells.length ? 'Pick a spell…' : 'Nothing you can learn'}</option>
              {masterSpells.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.name} (level {scrollLevel(s)}, DC {spellMasterDc(scrollLevel(s))})
                </option>
              ))}
            </select>
          </label>{' '}
          <button
            type="button"
            disabled={usedMaster || !spellKey}
            title={usedMaster ? 'Once a season' : 'Charisma check; free'}
            onClick={seekMaster}
          >
            Search
          </button>
        </div>
      )}
    </section>
  )
}
