import { useState } from 'react'
import { useAdventure } from '../game/AdventureContext'
import { useHeroActions } from '../game/HeroActionsContext'
import {
  ADVENTURE_TYPE_INFO,
  ADVENTURE_XP_REWARD,
  adventureScenes,
  currentCity,
  urbanTreasureReward,
  type Destination,
} from '../rules/adventure'
import NewAdventureMenu from './NewAdventureMenu'
import { PLOT_INFO } from '../rules/plots'
import HeatMeter from './HeatMeter'
import { useWorld } from '../game/WorldContext'
import { worldHex } from '../rules/world'
import { resetThresholds } from '../rules/hexChecks'
import DefyDeathButton from './DefyDeathButton'
import { useDungeons } from '../game/DungeonContext'

type Props = {
  heroLevel: number
  /**
   * Called when the player completes the adventure: the sheet adds the XP and rolls the treasure code, if any.
   * Returns what the treasure gave (for the end log), or null.
   */
  onComplete: (treasure: string | null) => string | null
}

/**
 * The "Adventure" line under Status: the running adventure (type and threat level) with Complete
 * (+1 XP) and Abandon (no XP), or "New adventure" when none is running. Below it the hero's city
 * (with the heat meter during an urban adventure), the other known cities and their heat, and the
 * last end-of-adventure log (heat check, cooling, arrival).
 */
export default function AdventureBar({ heroLevel, onComplete }: Props) {
  const { state, startAdventure, endAdventure, setHeat } = useAdventure()
  const { current: adventure, cities, mustLeave, lastLog } = state
  const city = currentCity(state)
  const others = cities.filter((c) => c.id !== city?.id)
  const [menuOpen, setMenuOpen] = useState(false)
  const [defyLog, setDefyLog] = useState<string | null>(null)
  /** The rest the hero takes before setting out (user: every adventure starts rested). */
  const [restLog, setRestLog] = useState<string | null>(null)
  const heroActions = useHeroActions()

  const finish = (destination?: Destination) => {
    // A won urban adventure pays a G(hero level) treasure (user, 2026-11-15).
    const treasure = adventure?.type === 'urban' ? urbanTreasureReward(heroLevel) : null
    const gained = onComplete(treasure)
    endAdventure({ completed: true, destination, treasure: gained ?? treasure })
  }
  // A wilderness adventure ends where the hero stands on the world map: in a city (village and up), that
  // city is the destination; anywhere else the hero stays out of town (current city unchanged).
  const { world, updateWorld } = useWorld()
  const complete = () => {
    if (adventure?.type !== 'wilderness') return finish()
    const here = world ? worldHex(world, world.hero)?.f : undefined
    if (here?.cityId && here.cityId !== city?.id) return finish({ kind: 'known', cityId: here.cityId })
    if (!here?.cityId && !window.confirm('You are not in a town. Complete the journey here, in the wilds?')) return
    finish({ kind: 'stay' })
  }
  // Urban adventures end through the Victory Point race (scenes.ts): Complete only once it is won.
  const outcome = adventure?.type === 'urban' ? adventureScenes(adventure).outcome : null
  const urbanUndecided = adventure?.type === 'urban' && outcome === null
  // An expedition ends in the Dungeon tab (leaving pays XP by rooms explored); abandoning drops it.
  const dungeons = useDungeons()
  const expedition = adventure?.type === 'dungeon' && !!adventure.dungeonId
  const abandon = () => {
    if (!window.confirm('Abandon this adventure? You gain no XP for it.')) return
    if (expedition) dungeons.set({ ...dungeons.latest(), expedition: null })
    endAdventure({ completed: false })
  }

  return (
    <div className="cs-adventure-area">
      <div className="cs-status cs-adventure">
        <span className="cs-status-label">Adventure:</span>
        {adventure ? (
          <>
            <span>
              <strong>{ADVENTURE_TYPE_INFO[adventure.type].name}</strong>
              {adventure.type === 'urban' && city ? ` in ${city.name}` : ''}, threat{' '}
              <strong title={adventure.threatChoice === 'level' ? 'Equal to your level' : 'Randomized'}>
                T {adventure.threat}
              </strong>
              {adventure.plot && (
                <>
                  , plot <strong title="See the city tab">{PLOT_INFO[adventure.plot.key].name}</strong>
                </>
              )}
            </span>
            {outcome === 'lost' ? (
              <button
                type="button"
                className="cs-adventure-btn"
                title="The opponent won the Victory Point race. No XP."
                onClick={() => endAdventure({ completed: false })}
              >
                End (lost)
              </button>
            ) : expedition ? (
              <>
                <span className="cs-status-none" title="Walk out of the entrance (or leave by magic) in the Dungeon tab">
                  leave from the Dungeon tab
                </span>
                <button type="button" className="cs-adventure-btn" onClick={abandon}>
                  Abandon
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="cs-adventure-btn"
                  disabled={urbanUndecided}
                  title={urbanUndecided ? 'Win the final Action scene first (see the city tab)' : undefined}
                  onClick={complete}
                >
                  Complete (+{ADVENTURE_XP_REWARD} XP
                  {adventure.type === 'urban' ? `, ${urbanTreasureReward(heroLevel)} treasure` : ''})
                </button>
                <button type="button" className="cs-adventure-btn" onClick={abandon}>
                  Abandon
                </button>
              </>
            )}
          </>
        ) : (
          <>
            <span className="cs-status-none">None</span>
            <button type="button" className="cs-adventure-btn" onClick={() => setMenuOpen(true)}>
              New adventure
            </button>
          </>
        )}
      </div>

      {city && (
        <div className="cs-status cs-city">
          <span className="cs-status-label">City:</span>
          <span>{city.name}</span>
          {adventure?.type === 'urban' ? (
            <HeatMeter heat={city.heat} onChange={setHeat} />
          ) : (
            <span className="cs-city-heat" title={`Base heat ${city.baseHeat}`}>
              heat {city.heat}
            </span>
          )}
          {mustLeave && (
            <span
              className="cs-city-leave"
              title="No urban adventures until a wilderness adventure takes you to another city"
            >
              Must leave
            </span>
          )}
          {others.length > 0 && (
            <details className="cs-cities">
              <summary>Other cities ({others.length})</summary>
              <ul>
                {others.map((c) => (
                  <li key={c.id} title={`Base heat ${c.baseHeat}`}>
                    {c.name}: heat {c.heat}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
      {lastLog && <p className="cs-adventure-log">{lastLog}</p>}
      {adventure && (
      <div className="cs-status cs-defy">
        <span className="cs-status-label">Danger:</span>
        <DefyDeathButton
          what="this danger"
          className="cs-adventure-btn"
          onResult={(r) => setDefyLog(r.log)}
        />
        {state.defyDeathCount > 0 && (
          <span className="cs-city-heat" title="Resets when the adventure is completed or abandoned">
            used {state.defyDeathCount}× this adventure
          </span>
        )}
      </div>
      )}
      {adventure && restLog && <p className="cs-adventure-log">{restLog}</p>}
      {adventure && defyLog && <p className="cs-adventure-log">{defyLog}</p>}

      <NewAdventureMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        heroLevel={heroLevel}
        state={state}
        mapProblem={(t) => {
          if (t === 'dungeon') return 'Dungeons are entered from the world map: travel to a dungeon and go in.'
          if (t !== 'urban' || !world) return null
          const here = worldHex(world, world.hero)?.f
          if (here?.cityId === city?.id) return null
          return here?.cityId
            ? `You stand in ${here.name}, but your journey hasn't ended there: complete a wilderness adventure in it first.`
            : `Urban adventures happen in a city: travel back to ${city?.name ?? 'your city'} on the world map.`
        }}
        onStart={(a, firstCity) => {
          // Every adventure starts rested (user, 2026-11-15): HP to max, spells readied, as a new day.
          const rested = heroActions.current()?.rest() ?? null
          setRestLog(rested && `Setting out rested. ${rested}`)
          startAdventure(a, firstCity)
          // A new wilderness adventure: the event and feature thresholds start again at 1 (user).
          if (a.type === 'wilderness') updateWorld(resetThresholds)
          setMenuOpen(false)
        }}
      />
    </div>
  )
}
