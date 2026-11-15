import { rollDie, defaultRng, type Rng } from './dice'
import { isPowerLevel, POWER_LEVEL_LABELS, type PowerLevel } from './une'

/**
 * Urban adventure plots (user rules, 2026-11-13; see CLAUDE.md "Urban adventure plots").
 * Flow: **draw plot → draw scenes → resolve scenes → update result**. The plot is drawn once, at random
 * (uniform over the 8 plots), when an urban adventure starts. It sets up who is involved (role slots the
 * player fills with an NPC from the city or a new random one) and the facts (crime, disaster, group).
 * Some slots and facts stay hidden until a **successful investigation scene** (`revealAfterInvestigation`).
 * Victory Points belong to scenes, not plots.
 */

// ---------------------------------------------------------------- data (urban/*.json)

export type UrbanEntry = { key: string; name: string }
export type InactionReason = UrbanEntry & {
  /** The antagonist is at least this strong ("Culprit's status": comparable). */
  antagonistMinPower: PowerLevel | null
  /** "No witnesses": the crime's witness is cleared. */
  noWitness: boolean
}
export type UrbanData = {
  locations: UrbanEntry[]
  disasters: UrbanEntry[]
  crimeTypes: UrbanEntry[]
  crimeLocations: UrbanEntry[]
  witnesses: UrbanEntry[]
  inactionReasons: InactionReason[]
  groups: UrbanEntry[]
}
export type RawUrbanData = Record<keyof UrbanData, { key: string; [field: string]: unknown }[]>

function entry(e: { key: string; [field: string]: unknown }, label: string): UrbanEntry {
  if (typeof e.name !== 'string' || !e.name.trim()) throw new Error(`${label} "${e.key}" needs a "name"`)
  return { key: e.key, name: e.name }
}

/** Checks the urban data folders (urban/README.md). Throws on bad data or an empty list. */
export function resolveUrbanData(raw: RawUrbanData): UrbanData {
  const list = (k: keyof UrbanData, label: string) => {
    if (raw[k].length === 0) throw new Error(`${label}: the list is empty`)
    return raw[k].map((e) => entry(e, label))
  }
  const reasons = list('inactionReasons', 'Inaction reason').map((base, i): InactionReason => {
    const effect = raw.inactionReasons[i].effect
    let antagonistMinPower: PowerLevel | null = null
    let noWitness = false
    if (effect !== undefined) {
      if (typeof effect !== 'object' || effect === null) throw new Error(`Inaction reason "${base.key}": bad "effect"`)
      const e = effect as Record<string, unknown>
      for (const field of Object.keys(e))
        if (field !== 'antagonist_min_power' && field !== 'no_witness')
          throw new Error(`Inaction reason "${base.key}": unknown effect "${field}"`)
      if (e.antagonist_min_power !== undefined) {
        if (!isPowerLevel(e.antagonist_min_power))
          throw new Error(`Inaction reason "${base.key}": antagonist_min_power must be a power level key`)
        antagonistMinPower = e.antagonist_min_power
      }
      if (e.no_witness !== undefined) {
        if (typeof e.no_witness !== 'boolean') throw new Error(`Inaction reason "${base.key}": no_witness must be true/false`)
        noWitness = e.no_witness
      }
    }
    return { ...base, antagonistMinPower, noWitness }
  })
  return {
    locations: list('locations', 'Urban location'),
    disasters: list('disasters', 'Disaster'),
    crimeTypes: list('crimeTypes', 'Crime type'),
    crimeLocations: list('crimeLocations', 'Crime location'),
    witnesses: list('witnesses', 'Witness'),
    inactionReasons: reasons,
    groups: list('groups', 'Marginalized group'),
  }
}

const pick = <T>(list: readonly T[], rng: Rng): T => list[rollDie(list.length, rng) - 1]

/** A key's display name; a key no longer in the data shows as itself. */
export const nameOf = (list: readonly UrbanEntry[], key: string | null): string =>
  key === null ? '' : (list.find((e) => e.key === key)?.name ?? key)

// ---------------------------------------------------------------- crimes (plots 5, 7, 8)

export type Crime = {
  type: string
  location: string
  /** Whether this crime has a witness at all (only crimes that already happened: plots 7, 8). */
  hasWitness: boolean
  /** Witness key; null = no witness ("No witnesses" clears it). */
  witness: string | null
  /** Why no action was taken (plot 7 only). */
  reason: string | null
}

/** Draws a crime in order: type, location, witness, reason (so the reason can clear the witness). */
export function drawCrime(
  data: UrbanData,
  options: { witness: boolean; reason: boolean },
  rng: Rng = defaultRng,
): { crime: Crime; minPower: PowerLevel | null } {
  const type = pick(data.crimeTypes, rng).key
  const location = pick(data.crimeLocations, rng).key
  let witness = options.witness ? pick(data.witnesses, rng).key : null
  const reason = options.reason ? pick(data.inactionReasons, rng) : null
  if (reason?.noWitness) witness = null
  return {
    crime: { type, location, hasWitness: options.witness, witness, reason: reason?.key ?? null },
    minPower: reason?.antagonistMinPower ?? null,
  }
}

export function describeCrime(data: UrbanData, c: Crime): string[] {
  const lines = [`${nameOf(data.crimeTypes, c.type)} at a ${nameOf(data.crimeLocations, c.location).toLowerCase()}`]
  if (c.hasWitness) lines.push(c.witness ? `Witness: ${nameOf(data.witnesses, c.witness).toLowerCase()}` : 'No witness')
  if (c.reason) lines.push(`Why nothing was done: ${nameOf(data.inactionReasons, c.reason).toLowerCase()}`)
  return lines
}

// ---------------------------------------------------------------- plots

export const PLOT_KEYS = [
  'assassination',
  'theft',
  'kidnapping',
  'disaster',
  'scheme',
  'ambition',
  'injustice',
  'persecution',
] as const
export type PlotKey = (typeof PLOT_KEYS)[number]
export const isPlotKey = (v: unknown): v is PlotKey => (PLOT_KEYS as readonly unknown[]).includes(v)

/** Names are Claude's working titles; summaries and goals follow the user's descriptions. */
export const PLOT_INFO: Record<PlotKey, { name: string; summary: string; goal: string }> = {
  assassination: {
    name: 'Assassination',
    summary: 'The antagonist wants to assassinate the target.',
    goal: 'Identify the assassins and protect the target.',
  },
  theft: {
    name: 'Theft',
    summary: 'The antagonist wants to steal something from the target.',
    goal: 'Identify the thief and protect what the target owns.',
  },
  kidnapping: {
    name: 'Kidnapping',
    summary: 'The antagonist has kidnapped the target.',
    goal: 'Find the kidnapper and free the target.',
  },
  disaster: {
    name: 'Disaster',
    summary: 'A disaster has struck a place in the city.',
    goal: 'Save the three people caught in it. The last one can only be saved once the action scene is over.',
  },
  scheme: {
    name: 'Scheme',
    summary: 'The antagonist is scheming a crime to harm the target.',
    goal: 'Stop the crime before it happens.',
  },
  ambition: {
    name: 'Rising ambition',
    summary: 'The target wants to advance their career or business, but the antagonist is sabotaging them.',
    goal: 'Help the target achieve their goal.',
  },
  injustice: {
    name: 'Injustice',
    summary: 'The target suffers from a crime the antagonist committed, and nothing was done about it.',
    goal: 'Uncover the antagonist and make them face justice.',
  },
  persecution: {
    name: 'Persecution',
    summary: 'The target belongs to a marginalized group and suffers from problems the antagonist caused.',
    goal: '', // depends on whether the antagonist is from the same group (plotGoal)
  },
}

export type SlotRole = 'antagonist' | 'target' | 'rescue' | 'actor'
export const isSlotRole = (v: unknown): v is SlotRole => v === 'antagonist' || v === 'target' || v === 'rescue' || v === 'actor'

/** A person the plot needs. The player fills it with an NPC in the city or a new random one. */
export type PlotSlot = {
  id: string
  role: SlotRole
  /** Shown prominently, e.g. "Antagonist", "Victim (target)", "To save (3)". */
  label: string
  npcId: string | null
  /** Hidden slots open after a successful investigation scene. */
  hidden: boolean
  /** A new random NPC for this slot is at least this strong. */
  minPower: PowerLevel | null
  /** Plot 3: recommend NPCs the hero already knows (in the city, by relationship). */
  preferKnown: boolean
  note: string | null
}

export type Plot = {
  key: PlotKey
  slots: PlotSlot[]
  crime: Crime | null
  /** Plot 5: the crime is only known after a successful investigation. */
  crimeHidden: boolean
  disaster: { location: string; disaster: string } | null
  /** Plot 8: the target's marginalized group. */
  group: string | null
  /** Plot 8: whether the antagonist is from the target's group (rolled at the start, 50/50). */
  sameGroup: boolean | null
  /** True once a successful investigation scene has revealed what was hidden. */
  investigated: boolean
  log: string[]
}

const VICTIM = 'Victim (target)'
const ANTAGONIST = 'Antagonist'

function slot(role: SlotRole, label: string, extra: Partial<PlotSlot> = {}): PlotSlot {
  return { id: role, role, label, npcId: null, hidden: false, minPower: null, preferKnown: false, note: null, ...extra }
}

const coin = (rng: Rng) => rollDie(2, rng) === 1

/** "Antagonist OR target" plots: one is known now (50/50), the other after an investigation. */
function eitherFirst(rng: Rng, log: string[]): PlotSlot[] {
  const antagonistFirst = coin(rng)
  log.push(`Known at the start: the ${antagonistFirst ? 'antagonist' : 'victim (target)'} (coin flip)`)
  return [
    slot('antagonist', ANTAGONIST, { hidden: !antagonistFirst }),
    slot('target', VICTIM, { hidden: antagonistFirst }),
  ]
}

/** Sets up a plot: rolls its facts and decides which people are known now and which stay hidden. */
export function setupPlot(key: PlotKey, data: UrbanData, rng: Rng = defaultRng): Plot {
  const log = [`Plot: ${PLOT_INFO[key].name}`]
  const plot: Plot = {
    key,
    slots: [],
    crime: null,
    crimeHidden: false,
    disaster: null,
    group: null,
    sameGroup: null,
    investigated: false,
    log,
  }
  switch (key) {
    case 'assassination':
    case 'theft':
      plot.slots = eitherFirst(rng, log)
      break
    case 'kidnapping':
      plot.slots = [
        slot('target', VICTIM, { preferKnown: true, note: 'Preferably someone you already know.' }),
        slot('antagonist', ANTAGONIST, { hidden: true }),
      ]
      break
    case 'disaster': {
      const location = pick(data.locations, rng).key
      const disaster = pick(data.disasters, rng).key
      plot.disaster = { location, disaster }
      log.push(`${nameOf(data.disasters, disaster)} at the ${nameOf(data.locations, location).toLowerCase()}`)
      plot.slots = [1, 2, 3].map((n) =>
        slot('rescue', `To save (${n})`, {
          id: `rescue${n}`,
          note: n === 3 ? "Can't be saved until the action scene is over." : null,
        }),
      )
      break
    }
    case 'scheme':
      plot.slots = eitherFirst(rng, log)
      plot.crime = drawCrime(data, { witness: false, reason: false }, rng).crime
      plot.crimeHidden = true
      break
    case 'ambition':
      plot.slots = [slot('target', 'Target'), slot('antagonist', ANTAGONIST, { hidden: true })]
      break
    case 'injustice': {
      const { crime, minPower } = drawCrime(data, { witness: true, reason: true }, rng)
      plot.crime = crime
      log.push(...describeCrime(data, crime))
      plot.slots = [
        slot('target', VICTIM),
        slot('antagonist', ANTAGONIST, {
          hidden: true,
          minPower,
          note: minPower ? `At least ${POWER_LEVEL_LABELS[minPower]} (${nameOf(data.inactionReasons, crime.reason)}).` : null,
        }),
      ]
      break
    }
    case 'persecution': {
      const group = pick(data.groups, rng).key
      const groupName = nameOf(data.groups, group).toLowerCase()
      plot.group = group
      plot.sameGroup = coin(rng)
      plot.crime = drawCrime(data, { witness: true, reason: false }, rng).crime
      log.push(`Group: ${groupName}`, ...describeCrime(data, plot.crime))
      log.push(`The antagonist is ${plot.sameGroup ? '' : 'not '}from the same group (coin flip)`)
      plot.slots = [
        slot('target', VICTIM, { note: `A member of the ${groupName}.` }),
        ...(plot.sameGroup
          ? [slot('actor', 'Crime victim', { note: `The antagonist's crime was against this person; the ${groupName} are blamed for it.` })]
          : []),
        slot('antagonist', ANTAGONIST, {
          hidden: true,
          note: plot.sameGroup ? `Also one of the ${groupName}.` : `Not one of the ${groupName}: a hate crime against the target.`,
        }),
      ]
      break
    }
  }
  return plot
}

/** Draws one of the 8 plots at random (uniform) and sets it up. */
export function drawPlot(data: UrbanData, rng: Rng = defaultRng): Plot {
  return setupPlot(pick(PLOT_KEYS, rng), data, rng)
}

export function plotGoal(plot: Plot, data: UrbanData): string {
  if (plot.key !== 'persecution') return PLOT_INFO[plot.key].goal
  const group = nameOf(data.groups, plot.group).toLowerCase()
  return plot.sameGroup
    ? `Make the antagonist face justice and help the ${group}, who are persecuted for that crime.`
    : `Protect the ${group} from further hate crimes, defuse tensions between the groups, and confront the antagonist.`
}

/** The plot's one-line summary, with its facts where they are known. */
export function plotSummary(plot: Plot, data: UrbanData): string {
  if (plot.key === 'disaster' && plot.disaster)
    return `${nameOf(data.disasters, plot.disaster.disaster)} has struck the ${nameOf(data.locations, plot.disaster.location).toLowerCase()}.`
  return PLOT_INFO[plot.key].summary
}

// ---------------------------------------------------------------- state changes (pure)

/** Puts an NPC in a slot (an open one). One NPC can't hold two slots. */
export function assignSlot(plot: Plot, slotId: string, npcId: string | null): Plot {
  const target = plot.slots.find((s) => s.id === slotId)
  if (!target || target.hidden) return plot
  if (npcId && plot.slots.some((s) => s.id !== slotId && s.npcId === npcId)) return plot
  if (target.npcId === npcId) return plot
  return { ...plot, slots: plot.slots.map((s) => (s.id === slotId ? { ...s, npcId } : s)) }
}

/** A successful investigation scene: hidden people can now be drawn, and a hidden crime is revealed. */
export function revealAfterInvestigation(plot: Plot, data: UrbanData): Plot {
  if (!hasHidden(plot)) return plot
  const log = [...plot.log, 'Investigation succeeded: hidden people and facts are revealed']
  if (plot.crime && plot.crimeHidden) log.push(...describeCrime(data, plot.crime))
  return {
    ...plot,
    slots: plot.slots.map((s) => (s.hidden ? { ...s, hidden: false } : s)),
    crimeHidden: false,
    investigated: true,
    log,
  }
}

export const hasHidden = (plot: Plot): boolean => plot.crimeHidden || plot.slots.some((s) => s.hidden)

/** Slots that need an NPC now. */
export const openSlots = (plot: Plot): PlotSlot[] => plot.slots.filter((s) => !s.hidden && !s.npcId)

/** Forgets NPCs that no longer exist (removed by the player): their slots open again. */
export function dropMissingNpcs(plot: Plot, exists: (npcId: string) => boolean): Plot {
  if (plot.slots.every((s) => !s.npcId || exists(s.npcId))) return plot
  return { ...plot, slots: plot.slots.map((s) => (s.npcId && !exists(s.npcId) ? { ...s, npcId: null } : s)) }
}
