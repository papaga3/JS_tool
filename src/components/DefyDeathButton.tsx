import { useAdventure } from '../game/AdventureContext'
import { useHeroActions } from '../game/HeroActionsContext'
import { defyDeathDice, rollDefyDeath, type DefyDeathResult } from '../rules/defyDeath'
import { canDefyDeath } from '../rules/adventure'

type Props = {
  /** What it bypasses, for the confirmation ("this check", "this fight"). */
  what: string
  onResult: (r: DefyDeathResult) => void
  className?: string
}

/**
 * Defy Death (src/rules/defyDeath.ts): one die per hero level, each through the damage table, taken from HP.
 * Survive → success; otherwise it fails and HP is set to 1. The die grows with each use this adventure.
 */
export default function DefyDeathButton({ what, onResult, className = 'plot-redraw' }: Props) {
  const { state, recordDefyDeath } = useAdventure()
  const heroActions = useHeroActions()
  const used = state.defyDeathCount
  const hero = heroActions.current()?.combatProfile()
  const dice = defyDeathDice(hero?.level ?? 1, used)

  const allowed = canDefyDeath(state)

  const defy = () => {
    if (!allowed) return
    const profile = heroActions.current()?.combatProfile()
    if (!profile) return
    if (
      !window.confirm(
        `Defy Death to get past ${what}? Roll ${dice}: each die can hurt you (via the damage table). ` +
          `If you survive, you succeed; if not, you fail and are left at 1 HP. The next one this adventure will be harder.`,
      )
    )
      return
    const r = rollDefyDeath(profile.level, used, profile.hp)
    heroActions.current()?.setHp(r.hp)
    recordDefyDeath()
    onResult(r)
  }

  return (
    <button
      type="button"
      className={className}
      disabled={!allowed}
      title={
        allowed
          ? `Roll ${dice}; each die deals damage through the damage table. Survive → success; otherwise fail at 1 HP.`
          : 'You can only Defy Death during an adventure.'
      }
      onClick={defy}
    >
      Defy Death ({dice})
    </button>
  )
}
