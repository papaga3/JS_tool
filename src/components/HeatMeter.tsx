import { HEAT_DIE, leaveChance } from '../rules/city'

type Props = {
  heat: number
  onChange: (heat: number) => void
}

/**
 * The city's heat meter, shown during an urban adventure. Heat is the DM's call (raised by hand when
 * the hero's actions make the locals wary). Ten segments fill up to the heat (heat 11+ always forces a move);
 * the tooltip gives the chance the end-of-adventure check (1d10 < heat) forces the hero to leave.
 */
export default function HeatMeter({ heat, onChange }: Props) {
  const chance = Math.round(leaveChance(heat) * 100)
  const title = `Heat ${heat}: after this adventure, roll 1d10; below ${heat} you must leave (${chance}% chance).`
  return (
    <span className="heat-meter" title={title}>
      <span className="heat-label">Heat</span>
      <button type="button" aria-label="Lower heat" disabled={heat <= 0} onClick={() => onChange(heat - 1)}>
        −
      </button>
      <span
        className="heat-bar"
        role="meter"
        aria-label="Heat"
        aria-valuemin={0}
        aria-valuemax={HEAT_DIE}
        aria-valuenow={Math.min(heat, HEAT_DIE)}
        aria-valuetext={`${heat}, ${chance}% chance to have to leave`}
      >
        {Array.from({ length: HEAT_DIE }, (_, i) => (
          <span key={i} className={`heat-seg${i < heat ? ' heat-seg-on' : ''}`} />
        ))}
      </span>
      <strong className="heat-value">{heat}</strong>
      <button type="button" aria-label="Raise heat" onClick={() => onChange(heat + 1)}>
        +
      </button>
      <span className="heat-chance">{chance}% leave</span>
    </span>
  )
}
