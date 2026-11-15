import { useState } from 'react'
import { useAdventure } from '../game/AdventureContext'
import { useNpcs } from '../game/NpcContext'
import {
  assignSlot,
  describeCrime,
  nameOf,
  PLOT_INFO,
  plotGoal,
  plotSummary,
  type Plot,
} from '../rules/plots'
import type { Location } from '../rules/location'
import type { RLevel } from '../rules/une'
import { urbanData } from '../data/urbanData'
import ActorDrawMenu from './ActorDrawMenu'
import { roleClass } from './plotRoles'

type Props = {
  plot: Plot
  location: Location
  rLevel: RLevel
  rLevelReason: string
  onSelectNpc: (id: string) => void
}

/**
 * The running urban adventure's plot: what is going on, the goal, the facts (crime, disaster, group) and
 * the people involved, each with a clear role label. Open roles get a "Draw" button; hidden ones say they
 * are revealed by a successful investigation scene.
 */
export default function PlotPanel({ plot, location, rLevel, rLevelReason, onSelectNpc }: Props) {
  const { updatePlot } = useAdventure()
  const { npcs } = useNpcs()
  const data = urbanData()
  const [drawing, setDrawing] = useState<string | null>(null)
  const drawingSlot = plot.slots.find((s) => s.id === drawing) ?? null
  const npcName = (id: string | null) => (id ? (npcs.find((n) => n.id === id)?.name ?? null) : null)

  return (
    <section className="plot-panel" aria-label="Plot">
      <header>
        <span className="plot-kicker">Plot</span>
        <h2>{PLOT_INFO[plot.key].name}</h2>
      </header>
      <p>{plotSummary(plot, data)}</p>
      <p className="plot-goal">
        <strong>Goal:</strong> {plotGoal(plot, data)}
      </p>

      {plot.group && (
        <p>
          <strong>Group:</strong> {nameOf(data.groups, plot.group)}
        </p>
      )}
      {plot.crime && (
        <div className="plot-crime">
          <strong>Crime:</strong>{' '}
          {plot.crimeHidden ? (
            <em>unknown until a successful investigation</em>
          ) : (
            describeCrime(data, plot.crime).join('. ') + '.'
          )}
        </div>
      )}

      <ul className="plot-slots">
        {plot.slots.map((s) => {
          const name = npcName(s.npcId)
          return (
            <li key={s.id} className={s.hidden ? 'plot-slot-hidden' : undefined}>
              <span className={`role-badge ${roleClass(s)}`}>{s.label}</span>
              {s.hidden ? (
                <em>Revealed by a successful investigation scene</em>
              ) : name ? (
                <>
                  <button type="button" className="plot-npc" onClick={() => onSelectNpc(s.npcId!)}>
                    {name}
                  </button>
                  <button
                    type="button"
                    className="plot-redraw"
                    title="Choose someone else"
                    onClick={() => setDrawing(s.id)}
                  >
                    change
                  </button>
                </>
              ) : (
                <button type="button" className="plot-draw" onClick={() => setDrawing(s.id)}>
                  Draw the {s.label.toLowerCase()}
                </button>
              )}
              {s.note && !s.hidden && <span className="plot-note">{s.note}</span>}
            </li>
          )
        })}
      </ul>

      <details className="plot-log">
        <summary>Rolls</summary>
        <ul>
          {plot.log.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      </details>

      <ActorDrawMenu
        open={drawingSlot !== null}
        onClose={() => setDrawing(null)}
        role={drawingSlot && { ...drawingSlot, className: roleClass(drawingSlot) }}
        excludeIds={plot.slots.flatMap((s) => (s.npcId ? [s.npcId] : []))}
        location={location}
        rLevel={rLevel}
        rLevelReason={rLevelReason}
        onPick={(npcId) => {
          if (drawingSlot) updatePlot((p) => assignSlot(p, drawingSlot.id, npcId))
          setDrawing(null)
        }}
      />
    </section>
  )
}
