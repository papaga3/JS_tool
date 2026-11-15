import { describe, expect, it } from 'vitest'
import { jobName, resolveJobs, rollJob } from './jobs'
import { allJobs } from '../data/npcData'

describe('NPC jobs', () => {
  it('loads the data folder', () => {
    expect(allJobs().length).toBeGreaterThan(0)
    expect(allJobs().every((j) => j.name.trim())).toBe(true)
  })
  it('rolls uniformly and names keys', () => {
    const jobs = resolveJobs([
      { key: 'a', name: 'Clerk' },
      { key: 'b', name: 'Sailor' },
    ])
    expect(rollJob(jobs, () => 0)).toBe('a')
    expect(rollJob(jobs, () => 0.99)).toBe('b')
    expect(rollJob([], () => 0)).toBeNull()
    expect(jobName(jobs, 'b')).toBe('Sailor')
    expect(jobName(jobs, 'gone')).toBe('gone')
    expect(jobName(jobs, null)).toBeNull()
  })
  it('rejects an entry without a name', () => {
    expect(() => resolveJobs([{ key: 'x' }])).toThrow(/name/)
  })
})
