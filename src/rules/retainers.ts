/**
 * Retainers: adventuring companions found with "Seek retainers" (BFRPG, Part 4).
 *
 * TODO: the generation algorithm will be supplied by the user. Until then no candidates are
 * generated, and the hiring menu shows an empty list. Extend RetainerCandidate with whatever the
 * algorithm produces.
 */
export type RetainerCandidate = {
  id: string
  name: string
}

export function generateRetainers(): RetainerCandidate[] {
  return []
}
