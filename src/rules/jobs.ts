import { rollDie, defaultRng, type Rng } from './dice'

/**
 * NPC job titles (user rule, 2026-11-13: every NPC has a job). Data: `npc/job/*.json`, `{key, name}`.
 * An NPC stores the job key; a key no longer in the data still shows (as the key) so nothing is lost.
 */
export type Job = { key: string; name: string }

/** Checks the merged entries. Throws on an entry without a name. */
export function resolveJobs(entries: readonly { key: string; name?: unknown }[]): Job[] {
  return entries.map((e) => {
    if (typeof e.name !== 'string' || !e.name.trim()) throw new Error(`NPC job "${e.key}" needs a "name"`)
    return { key: e.key, name: e.name }
  })
}

/** A random job key (uniform), or null if there are no jobs. */
export function rollJob(jobs: readonly Job[], rng: Rng = defaultRng): string | null {
  return jobs.length ? jobs[rollDie(jobs.length, rng) - 1].key : null
}

export function jobName(jobs: readonly Job[], key: string | null): string | null {
  if (!key) return null
  return jobs.find((j) => j.key === key)?.name ?? key
}
