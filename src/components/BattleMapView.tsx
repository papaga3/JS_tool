import { useRef } from 'react'
import {
  TERRAIN_INFO,
  cellLabel,
  footprint,
  type BattleMap,
  type CreatureSize,
  type Pos,
} from '../rules/battleMap'
import { monsterTokenUrl } from '../rules/monsters'
import './BattleMapView.css'

export type MapToken = {
  id: string
  kind: 'hero' | 'enemy'
  name: string
  pos: Pos
  size: CreatureSize
  /** Monster token path (enemies). */
  token?: string
  dead?: boolean
  /** Selected (the target, or the token being moved in the editor). */
  selected?: boolean
}

type Props = {
  map: BattleMap
  tokens: readonly MapToken[]
  /** Squares to highlight by index: where the hero can move ("dash": only by spending the action). */
  highlights?: ReadonlyMap<number, 'move' | 'dash'>
  /** A square was clicked (`drag`: the pointer moved onto it with the button held: the editor paints). */
  onCell?: (pos: Pos, drag: boolean) => void
  onToken?: (id: string) => void
}

/** Pixels per square: big enough to click, small enough that a 30×30 map fits. */
const squarePixels = (width: number) => Math.max(16, Math.min(32, Math.floor(600 / width)))

/**
 * The battle map (rules in src/rules/battleMap.ts): one square per 5', terrain by colour, water as a blue
 * layer, tokens on top (large creatures cover 2×2). Square labels ("C7") match the fight log.
 */
export default function BattleMapView({ map, tokens, highlights, onCell, onToken }: Props) {
  const px = squarePixels(map.width)
  const painting = useRef(false)
  return (
    <div
      className="bm"
      style={{ width: map.width * px, height: map.height * px, gridTemplateColumns: `repeat(${map.width}, ${px}px)` }}
      onPointerUp={() => (painting.current = false)}
      onPointerLeave={() => (painting.current = false)}
    >
      {map.cells.map((c, i) => {
        const pos = { x: i % map.width, y: Math.floor(i / map.width) }
        const hl = highlights?.get(i)
        return (
          <div
            key={i}
            className={`bm-cell bm-${c.terrain}${c.water ? ' bm-water' : ''}${hl ? ` bm-hl-${hl}` : ''}`}
            title={`${cellLabel(pos)}: ${TERRAIN_INFO[c.terrain].name}${c.water ? ', water' : ''}${hl === 'dash' ? ' (uses your action)' : ''}`}
            onPointerDown={(e) => {
              e.preventDefault()
              painting.current = true
              onCell?.(pos, false)
            }}
            onPointerEnter={() => {
              if (painting.current) onCell?.(pos, true)
            }}
          />
        )
      })}
      {tokens.map((t) => {
        const side = footprint(t.size) * px
        return (
          <button
            key={t.id}
            type="button"
            className={`bm-token bm-token-${t.kind}${t.dead ? ' bm-token-dead' : ''}${t.selected ? ' bm-token-selected' : ''}`}
            style={{ left: t.pos.x * px, top: t.pos.y * px, width: side, height: side }}
            title={`${t.name} (${cellLabel(t.pos)})${t.dead ? ': dead' : ''}`}
            aria-label={t.name}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onToken?.(t.id)}
          >
            {t.kind === 'hero' ? (
              <span className="bm-hero">You</span>
            ) : (
              <img src={monsterTokenUrl(t.token)} alt="" width={side} height={side} draggable={false} />
            )}
          </button>
        )
      })}
    </div>
  )
}
