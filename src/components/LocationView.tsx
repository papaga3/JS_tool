import { useMemo, useState } from 'react'
import { useNpcs } from '../game/NpcContext'
import { useAdventure } from '../game/AdventureContext'
import { useRLevel } from '../game/useRLevel'
import { cityLocationId, type Location } from '../rules/location'
import type { PlotSlot } from '../rules/plots'
import NpcList from './NpcList'
import NpcDetail from './NpcDetail'
import PlotPanel from './PlotPanel'
import ScenePanel from './ScenePanel'
import { adventureScenes } from '../rules/adventure'
import { challengeDc } from '../rules/challenges'
import DungeonView from './DungeonView'

/** The current city or dungeon: its NPCs on the left (and the open one); the city's plot or the dungeon on the right. */
export default function LocationView({ location }: { location: Location | null }) {
  if (!location) {
    return (
      <div className="view-empty">
        <p>You aren't anywhere yet.</p>
        <p>Start an urban adventure (it names your city), or go into a dungeon from the world map.</p>
      </div>
    )
  }
  return <LocationPanels key={location.id} location={location} />
}

function LocationPanels({ location }: { location: Location }) {
  const { npcs } = useNpcs()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = npcs.find((n) => n.id === selectedId && n.locationId === location.id) ?? null
  const { rLevel, reason } = useRLevel()
  // The plot of the urban adventure running in this city, if any.
  const adventure = useAdventure().state.current
  const plot =
    adventure?.type === 'urban' && adventure.cityId && cityLocationId(adventure.cityId) === location.id
      ? (adventure.plot ?? null)
      : null
  const roles = useMemo(() => {
    const map = new Map<string, PlotSlot>()
    for (const s of plot?.slots ?? []) if (s.npcId) map.set(s.npcId, s)
    return map
  }, [plot])
  return (
    <div className="location-view">
      <NpcList location={location} selectedId={selected?.id ?? null} onSelect={setSelectedId} roles={roles} />
      {selected && (
        <NpcDetail
          key={selected.id}
          npc={selected}
          all={npcs}
          role={roles.get(selected.id) ?? null}
          onClose={() => setSelectedId(null)}
        />
      )}
      <div className="map-canvas" aria-label={`${location.kind === 'city' ? 'City' : 'Dungeon'} map`}>
        {location.kind === 'dungeon' ? (
          <DungeonView />
        ) : plot ? (
          <div className="adventure-board">
            <PlotPanel plot={plot} location={location} rLevel={rLevel} rLevelReason={reason} onSelectNpc={setSelectedId} />
            <ScenePanel
              scenes={adventureScenes(adventure)}
              plot={plot}
              dc={challengeDc(adventure!.threat)}
              threat={adventure!.threat}
              location={location}
              rLevel={rLevel}
              rLevelReason={reason}
            />
          </div>
        ) : (
          <p className="map-placeholder">{location.name}</p>
        )}
      </div>
    </div>
  )
}
