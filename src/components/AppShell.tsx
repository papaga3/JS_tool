import { useMemo, useState } from 'react'
import CharacterSheet from './CharacterSheet'
import FloatingWindow from './FloatingWindow'
import LocationView from './LocationView'
import { useAdventure } from '../game/AdventureContext'
import { currentLocation } from '../rules/location'
import { defaultRect, type Rect } from '../rules/windowRect'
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
  const location = useMemo(() => currentLocation(state), [state])

  // First run: place the window for this screen (not saved until it is moved or resized).
  const [fallbackRect] = useState<Rect>(() => defaultRect({ width: window.innerWidth, height: window.innerHeight }))
  const sheetRect = layout.sheetRect ?? fallbackRect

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
      </nav>

      <main className="app-view" role="tabpanel" id={`view-${layout.view}`} aria-labelledby={`tab-${layout.view}`}>
        {layout.view === 'world' ? (
          <div className="map-canvas world-map" aria-label="World map" />
        ) : (
          <LocationView location={location} />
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
    </div>
  )
}
