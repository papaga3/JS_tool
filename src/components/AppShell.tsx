import { useMemo, useState } from 'react'
import CharacterSheet from './CharacterSheet'
import CreditsWindow from './CreditsWindow'
import DiceRoller from './DiceRoller'
import FloatingWindow from './FloatingWindow'
import LocationView from './LocationView'
import WorldMapView from './WorldMapView'
import JourneyPanel from './JourneyPanel'
import { useAdventure } from '../game/AdventureContext'
import { useGameSession } from '../game/GameSessionContext'
import { currentLocation } from '../rules/location'
import { defaultRect, sideRect, type Rect } from '../rules/windowRect'
import { usePersistence } from '../storage/usePersistence'
import { DEFAULT_LAYOUT, loadLayout, saveLayout, type Layout, type MapView } from '../storage/layoutSave'
import './AppShell.css'

/**
 * The app's frame: a tab bar with two map tabs (world map, current city/dungeon; one shown at a time)
 * and a Character sheet tab that toggles the free-floating sheet window over the map.
 * The layout (tab, sheet shown, sheet position and size) is saved in slot `layout`.
 */
export default function AppShell() {
  const [layout, setLayout] = useState<Layout>(DEFAULT_LAYOUT)
  usePersistence({ value: layout, load: loadLayout, save: saveLayout, restore: setLayout, label: 'layout' })

  const { state } = useAdventure()
  // A new game remounts the map views and the dice roller, so nothing from the old game lingers.
  const { gameId } = useGameSession()
  const location = useMemo(() => currentLocation(state), [state])

  // First run: place the window for this screen (not saved until it is moved or resized).
  const [fallbackRect] = useState<Rect>(() => defaultRect({ width: window.innerWidth, height: window.innerHeight }))
  const sheetRect = layout.sheetRect ?? fallbackRect
  const [diceFallback] = useState<Rect>(() => sideRect({ width: window.innerWidth, height: window.innerHeight }))
  const diceRect = layout.diceRect ?? diceFallback
  const [creditsOpen, setCreditsOpen] = useState(false)

  const showView = (view: MapView) => setLayout((l) => (l.view === view ? l : { ...l, view }))
  const tabs: { view: MapView; label: string }[] = [
    { view: 'world', label: 'World map' },
    { view: 'location', label: location?.name ?? 'Location' },
  ]

  return (
    <div className="app-shell">
      <nav className="app-tabs" aria-label="Views">
        <div role="tablist" className="app-tabs-maps">
          {tabs.map((t) => (
            <button
              key={t.view}
              type="button"
              role="tab"
              id={`tab-${t.view}`}
              aria-selected={layout.view === t.view}
              aria-controls={`view-${t.view}`}
              className="app-tab"
              onClick={() => showView(t.view)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="app-tab app-tab-sheet"
          aria-pressed={layout.sheetOpen}
          title={layout.sheetOpen ? 'Hide the character sheet' : 'Show the character sheet'}
          onClick={() => setLayout((l) => ({ ...l, sheetOpen: !l.sheetOpen }))}
        >
          Character sheet
        </button>
        <button
          type="button"
          className="app-tab app-tab-sheet"
          aria-pressed={layout.diceOpen}
          title={layout.diceOpen ? 'Hide the dice roller' : 'Show the dice roller'}
          onClick={() => setLayout((l) => ({ ...l, diceOpen: !l.diceOpen }))}
        >
          Dice
        </button>
      </nav>

      <main className="app-view" role="tabpanel" id={`view-${layout.view}`} aria-labelledby={`tab-${layout.view}`}>
        {layout.view === 'world' ? (
          <WorldMapView key={gameId} side={(selected) => <JourneyPanel selected={selected} />} />
        ) : (
          <LocationView key={gameId} location={location} />
        )}
      </main>

      <FloatingWindow
        title="Character sheet"
        open={layout.sheetOpen}
        rect={sheetRect}
        onRectChange={(sheetRect) => setLayout((l) => ({ ...l, sheetRect }))}
        onClose={() => setLayout((l) => ({ ...l, sheetOpen: false }))}
      >
        <CharacterSheet />
      </FloatingWindow>

      <FloatingWindow
        title="Dice"
        open={layout.diceOpen}
        rect={diceRect}
        onRectChange={(diceRect) => setLayout((l) => ({ ...l, diceRect }))}
        onClose={() => setLayout((l) => ({ ...l, diceOpen: false }))}
      >
        <DiceRoller key={gameId} />
      </FloatingWindow>

      <button
        type="button"
        className="credits-tab"
        aria-pressed={creditsOpen}
        title="Credits and licences"
        onClick={() => setCreditsOpen(true)}
      >
        Credits
      </button>
      <CreditsWindow open={creditsOpen} onClose={() => setCreditsOpen(false)} />
    </div>
  )
}
