import type { Location } from '../rules/location'
import NpcList from './NpcList'

/** The current city or dungeon: its NPCs on the left, the (future) local map on the right. */
export default function LocationView({ location }: { location: Location | null }) {
  if (!location) {
    return (
      <div className="view-empty">
        <p>You aren't anywhere yet.</p>
        <p>Start an urban adventure (it names your city) or a dungeon adventure from the character sheet.</p>
      </div>
    )
  }
  return (
    <div className="location-view">
      <NpcList key={location.id} location={location} />
      <div className="map-canvas" aria-label={`${location.kind === 'city' ? 'City' : 'Dungeon'} map`}>
        <p className="map-placeholder">{location.name}</p>
      </div>
    </div>
  )
}
