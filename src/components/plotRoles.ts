import type { PlotSlot, SlotRole } from '../rules/plots'

/** CSS class per plot role, so the antagonist / victim / people to save are told apart at a glance. */
export const ROLE_CLASS: Record<SlotRole, string> = {
  antagonist: 'role-antagonist',
  target: 'role-target',
  rescue: 'role-rescue',
  actor: 'role-actor',
}

export const roleClass = (slot: PlotSlot): string => ROLE_CLASS[slot.role]
