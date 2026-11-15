import { allJobs } from '../data/npcData'
import { rollJob } from '../rules/jobs'

type Props = { value: string | null; onChange: (job: string | null) => void; label?: string }

/** Pick an NPC's job title, or roll a random one (npc/job/*.json). */
export default function JobSelect({ value, onChange, label = 'Job' }: Props) {
  const jobs = allJobs()
  const known = value === null || jobs.some((j) => j.key === value)
  return (
    <span className="job-select">
      <select aria-label={label} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">— no job —</option>
        {!known && <option value={value}>{value}</option>}
        {jobs.map((j) => (
          <option key={j.key} value={j.key}>
            {j.name}
          </option>
        ))}
      </select>
      <button type="button" title="Random job" aria-label={`Random ${label.toLowerCase()}`} onClick={() => onChange(rollJob(jobs))}>
        🎲
      </button>
    </span>
  )
}
