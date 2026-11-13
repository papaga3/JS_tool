import { useState } from 'react'
import { useAdventure } from '../game/AdventureContext'
import { ADVENTURE_TYPE_INFO, ADVENTURE_XP_REWARD, currentCity, type Destination } from '../rules/adventure'
import NewAdventureMenu from './NewAdventureMenu'
import HeatMeter from './HeatMeter'
import CompleteWildernessMenu from './CompleteWildernessMenu'

type Props = {
  heroLevel: number
  /** Called when the player completes the adventure (the sheet adds the XP). */
  onComplete: () => void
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
  const [wildCompleteOpen, setWildCompleteOpen] = useState(false)

  const finish = (destination?: Destination) => {
    onComplete()
    endAdventure({ completed: true, destination })
  }
  // A wilderness adventure first asks where the journey ended.
  const complete = () => (adventure?.type === 'wilderness' ? setWildCompleteOpen(true) : finish())
  const abandon = () => {
    if (window.confirm('Abandon this adventure? You gain no XP for it.')) endAdventure({ completed: false })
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
            </span>
            <button type="button" className="cs-adventure-btn" onClick={complete}>
              Complete (+{ADVENTURE_XP_REWARD} XP)
            </button>
            <button type="button" className="cs-adventure-btn" onClick={abandon}>
              Abandon
            </button>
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

      <CompleteWildernessMenu
        open={wildCompleteOpen}
        onClose={() => setWildCompleteOpen(false)}
        cities={cities}
        current={city}
        mustLeave={mustLeave}
        onComplete={(destination) => {
          setWildCompleteOpen(false)
          finish(destination)
        }}
      />
      <NewAdventureMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        heroLevel={heroLevel}
        state={state}
        onStart={(a, firstCity) => {
          startAdventure(a, firstCity)
          setMenuOpen(false)
        }}
      />
    </div>
  )
}
