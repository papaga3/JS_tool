import { isPlotKey, isSlotRole, type Crime, type Plot, type PlotSlot } from '../rules/plots'
import { isPowerLevel } from '../rules/une'

/** Reads a saved urban plot (part of the adventure save), tolerating damage. Null if unusable. */
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown): v is string => typeof v === 'string'
const strOrNull = (v: unknown): string | null => (str(v) ? v : null)

function readSlot(v: unknown): PlotSlot | null {
  if (!isObject(v) || !str(v.id) || !isSlotRole(v.role) || !str(v.label)) return null
  return {
    id: v.id,
    role: v.role,
    label: v.label,
    npcId: strOrNull(v.npcId),
    hidden: v.hidden === true,
    minPower: isPowerLevel(v.minPower) ? v.minPower : null,
    preferKnown: v.preferKnown === true,
    note: strOrNull(v.note),
  }
}

function readCrime(v: unknown): Crime | null {
  if (!isObject(v) || !str(v.type) || !str(v.location)) return null
  return {
    type: v.type,
    location: v.location,
    hasWitness: v.hasWitness === true,
    witness: strOrNull(v.witness),
    reason: strOrNull(v.reason),
  }
}

export function readPlot(v: unknown): Plot | null {
  if (!isObject(v) || !isPlotKey(v.key) || !Array.isArray(v.slots)) return null
  const d = v.disaster
  return {
    key: v.key,
    slots: v.slots.map(readSlot).filter((s): s is PlotSlot => s !== null),
    crime: readCrime(v.crime),
    crimeHidden: v.crimeHidden === true,
    disaster: isObject(d) && str(d.location) && str(d.disaster) ? { location: d.location, disaster: d.disaster } : null,
    group: strOrNull(v.group),
    sameGroup: typeof v.sameGroup === 'boolean' ? v.sameGroup : null,
    investigated: v.investigated === true,
    log: Array.isArray(v.log) ? v.log.filter(str) : [],
  }
}
