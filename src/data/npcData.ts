import { mergeDataFiles } from '../rules/dataFiles'
import { resolveJobs, type Job } from '../rules/jobs'

/**
 * NPC data folders (see npc/README.md), bundled at build time. Small, so loaded eagerly: no startup wait.
 */
const jobFiles = import.meta.glob('../../npc/job/*.json', { eager: true, import: 'default' })

const JOBS: Job[] = resolveJobs(mergeDataFiles<{ key: string; name?: unknown }>(jobFiles, 'NPC jobs'))

export const allJobs = (): readonly Job[] => JOBS
