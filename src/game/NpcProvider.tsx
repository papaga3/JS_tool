import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { NpcContext, type NpcContextValue } from './NpcContext'
import { rollJob } from '../rules/jobs'
import { allJobs } from '../data/npcData'
import { usePersistence } from '../storage/usePersistence'
import { loadNpcs, saveNpcs } from '../storage/npcSave'
import { createNpc, removeNpc as removeNpcRule, updateNpc as updateNpcRule, type Npc } from '../rules/npc'

/** Holds every NPC for the app; saved in slot `npcs`. */
export default function NpcProvider({ children }: { children: ReactNode }) {
  const [npcs, setNpcs] = useState<Npc[]>([])

  const addNpc = useCallback((name: string, locationId: string) => {
    if (!name.trim()) return
    // id and job drawn outside the updater (StrictMode re-runs it); every NPC gets a job (user rule)
    const npc = createNpc(name, locationId, undefined, { job: rollJob(allJobs()) })
    setNpcs((all) => [...all, npc])
  }, [])
  const addNpcs = useCallback((added: Npc[]) => {
    if (added.length) setNpcs((all) => [...all, ...added])
  }, [])
  const updateNpc = useCallback(
    (id: string, change: Partial<Omit<Npc, 'id'>>) => setNpcs((all) => updateNpcRule(all, id, change)),
    [],
  )
  const removeNpc = useCallback((id: string) => setNpcs((all) => removeNpcRule(all, id)), [])
  const resetNpcs = useCallback(() => setNpcs([]), [])

  usePersistence({ value: npcs, load: loadNpcs, save: saveNpcs, restore: setNpcs, label: 'NPCs' })

  const value = useMemo<NpcContextValue>(
    () => ({ npcs, addNpc, addNpcs, updateNpc, removeNpc, resetNpcs }),
    [npcs, addNpc, addNpcs, updateNpc, removeNpc, resetNpcs],
  )
  return <NpcContext.Provider value={value}>{children}</NpcContext.Provider>
}
