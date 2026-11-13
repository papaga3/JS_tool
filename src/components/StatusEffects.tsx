import { usePlayer } from '../game/PlayerContext'
import { findEffect, groupStatusEffects, isRemovableSource } from '../game/player'
import { formatDuration } from '../rules/effects'

/**
 * The player's active status effects, read from the shared player state. Stacks show ×N.
 * Hover shows each instance's origin and rolled duration. Effects applied by the player (potions,
 * spells, manual) can be ended with × (there's no game clock yet to expire them); rule-driven ones
 * (encumbered) are managed by their rule.
 */
export default function StatusEffects() {
  const { player, removeStatusEffect } = usePlayer()
  const stacks = groupStatusEffects(player)

  return (
    <div className="cs-status" aria-live="polite">
      <span className="cs-status-label">Status:</span>
      {stacks.length === 0 ? (
        <span className="cs-status-none">None</span>
      ) : (
        <ul aria-label="Active status effects">
          {stacks.map((s) => {
            const instances = player.statusEffects.filter((e) => e.key === s.key)
            const removable = instances.filter((e) => isRemovableSource(e.source))
            const description = findEffect(s.key)?.description
            const title = [
              description,
              ...instances.map(
                (e) =>
                  `• ${e.origin ?? e.source}${e.duration ? `, ${formatDuration(e.duration)}` : ''}`,
              ),
            ]
              .filter(Boolean)
              .join('\n')
            return (
              <li key={s.key} className={`cs-effect cs-effect-${s.key}`} title={title}>
                {s.name}
                {s.count > 1 && (
                  <span className="cs-effect-count" aria-label={`${s.count} stacks`}>
                    {' '}
                    ×{s.count}
                  </span>
                )}
                {removable.length > 0 && (
                  <button
                    type="button"
                    className="cs-effect-end"
                    aria-label={`End one ${s.name}`}
                    title={`End one ${s.name} (the most recent)`}
                    onClick={() => removeStatusEffect(removable[removable.length - 1].id)}
                  >
                    ×
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
