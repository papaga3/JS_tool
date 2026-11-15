import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import flags from '../../flags.json'
import { WorldContext, type WorldContextValue } from './WorldContext'
import { usePersistence } from '../storage/usePersistence'
import { loadWorldState, saveWorldState } from '../storage/worldSave'
import { createWorld, DEFAULT_MAP_SIZE, generateTerrain, rollWorldSeed, type WorldState } from '../rules/world'
import type { Hex } from '../rules/hex'
import type { MapSize } from '../rules/hex'

/** Map size from flags.json (`world_map_width` × `world_map_height`, the DM can change it). */
function configuredSize(): MapSize {
  const f = flags as Record<string, unknown>
  const width = typeof f.world_map_width === 'number' && f.world_map_width > 0 ? f.world_map_width : DEFAULT_MAP_SIZE.width
  const height =
    typeof f.world_map_height === 'number' && f.world_map_height > 0 ? f.world_map_height : DEFAULT_MAP_SIZE.height
  return { width: Math.floor(width), height: Math.floor(height) }
}

/**
 * Holds the world map; saved in slot `world`. Generation rolls dice, so it runs in the handlers here (never
 * inside a state updater) on the latest world, then stores the result.
 */
export default function WorldProvider({ children }: { children: ReactNode }) {
  const [world, setWorld] = useState<WorldState | null>(null)
  const latest = useRef(world)
  useEffect(() => {
    latest.current = world
  })

  usePersistence({
    value: world,
    // No saved world (first run or an old save): make one.
    load: async (store) => (await loadWorldState(store)) ?? createWorld({ seed: rollWorldSeed(), size: configuredSize() }),
    save: saveWorldState,
    restore: (w) => {
      latest.current = w
      setWorld(w)
    },
    label: 'world map',
  })

  const newWorld = useCallback((options: { townName?: string; townCityId?: string }) => {
    const w = createWorld({ seed: rollWorldSeed(), size: configuredSize(), ...options })
    latest.current = w
    setWorld(w)
  }, [])

  const revealArea = useCallback((center: Hex, radius: number) => {
    const w = latest.current
    if (!w) return
    const next = generateTerrain(w, center, Math.max(0, Math.floor(radius)))
    latest.current = next
    setWorld(next)
  }, [])

  const updateWorld = useCallback((change: (w: WorldState) => WorldState) => {
    const w = latest.current
    if (!w) return
    const next = change(w)
    latest.current = next
    setWorld(next)
  }, [])

  const value = useMemo<WorldContextValue>(
    () => ({ world, newWorld, revealArea, updateWorld }),
    [world, newWorld, revealArea, updateWorld],
  )
  return <WorldContext.Provider value={value}>{children}</WorldContext.Provider>
}
