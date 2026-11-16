import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  TERRAIN_INFO,
  cellLabel,
  footprint,
  type BattleMap,
  type CreatureSize,
  type Pos,
} from '../rules/battleMap'
import { monsterTokenUrl } from '../rules/monsters'
import { assetUrl, heroTokenUrl } from '../rules/tokens'
import type { ItemInfo } from '../rules/itemInfo'
import { usePinItemInfo } from './itemInfo/ItemInfoContext'
import './BattleMapView.css'

export type MapToken = {
  id: string
  kind: 'hero' | 'enemy'
  name: string
  pos: Pos
  size: CreatureSize
  /** Token path under public/assets/ (enemies: the monster's; hero: the class's). */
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
  /** A token's stat sheet for the right-click menu's "Inspect" (null: no sheet, e.g. the hero). */
  inspect?: (id: string) => ItemInfo | null
  /** Zoom in percent (ZOOM_MIN–ZOOM_MAX): scales squares and tokens; the grid keeps its squares. */
  zoom?: number
  onZoomChange?: (zoom: number) => void
}

export const ZOOM_MIN = 70
export const ZOOM_MAX = 300
export const ZOOM_DEFAULT = 100

/** Pixels per square at 100%: big enough to click, small enough that a 30×30 map fits. */
const basePixels = (width: number) => Math.max(16, Math.min(32, Math.floor(600 / width)))
const squarePixels = (width: number, zoom: number) =>
  Math.max(1, Math.round((basePixels(width) * Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom))) / 100))

type Menu = { id: string; x: number; y: number; info: ItemInfo | null }

/**
 * The battle map (rules in src/rules/battleMap.ts): one square per 5', terrain by colour, water as a blue
 * layer, tokens on top (large creatures cover 2×2). Square labels ("C7") match the fight log.
 */
export default function BattleMapView({
  map,
  tokens,
  highlights,
  onCell,
  onToken,
  inspect,
  zoom = ZOOM_DEFAULT,
  onZoomChange,
}: Props) {
  const px = squarePixels(map.width, zoom)
  const painting = useRef(false)
  const pinItemInfo = usePinItemInfo()
  const [menu, setMenu] = useState<Menu | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  // The token menu is a popover (top layer, above the fight's modal dialog), kept on screen.
  useLayoutEffect(() => {
    const el = menuRef.current
    if (!el || !menu) return
    el.showPopover()
    const { width, height } = el.getBoundingClientRect()
    el.style.left = `${Math.max(4, Math.min(menu.x, window.innerWidth - width - 4))}px`
    el.style.top = `${Math.max(4, Math.min(menu.y, window.innerHeight - height - 4))}px`
  }, [menu])

  // Click elsewhere, Escape or scrolling closes the menu.
  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    const onPointerDown = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) close()
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // Don't let Escape also close the fight dialog.
      e.preventDefault()
      e.stopPropagation()
      close()
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('scroll', close, true)
    }
  }, [menu])

  const menuToken = menu && tokens.find((t) => t.id === menu.id)

  return (
    <div className="bm-wrap">
      {onZoomChange && (
        <label className="bm-zoom" title="Zoom the map: squares and tokens grow or shrink together">
          Zoom{' '}
          <input
            type="range"
            min={ZOOM_MIN}
            max={ZOOM_MAX}
            step={10}
            value={zoom}
            onChange={(e) => onZoomChange(Number(e.target.value))}
          />{' '}
          <span className="bm-zoom-value">{zoom}%</span>
          {zoom !== ZOOM_DEFAULT && (
            <button type="button" className="plot-redraw" onClick={() => onZoomChange(ZOOM_DEFAULT)}>
              reset
            </button>
          )}
        </label>
      )}
      <div className="bm-viewport">
        <div
          className="bm"
          style={{
            width: map.width * px,
            height: map.height * px,
            gridTemplateColumns: `repeat(${map.width}, ${px}px)`,
          }}
          onPointerUp={() => (painting.current = false)}
          onPointerLeave={() => (painting.current = false)}
        >
          {map.cells.map((c, i) => {
            const pos = { x: i % map.width, y: Math.floor(i / map.width) }
            const hl = highlights?.get(i)
            const tile = c.terrain === 'wall' ? map.art?.wall : map.art?.floor
            return (
              <div
                key={i}
                style={tile ? { backgroundImage: `url(${assetUrl(tile)})`, backgroundSize: 'cover' } : undefined}
                className={`bm-cell bm-${c.terrain}${c.water ? ' bm-water' : ''}${hl ? ` bm-hl-${hl}` : ''}${tile ? ' bm-tiled' : ''}`}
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
          {map.art?.decor.map((d, n) => (
            <img
              key={`decor-${n}`}
              className="bm-decor"
              src={assetUrl(d.sprite)}
              alt=""
              draggable={false}
              style={{ left: d.x * px, top: d.y * px, width: px, height: px }}
            />
          ))}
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
                onContextMenu={(e) => {
                  e.preventDefault()
                  setMenu({ id: t.id, x: e.clientX, y: e.clientY, info: inspect?.(t.id) ?? null })
                }}
              >
                <img
                  src={t.kind === 'hero' ? heroTokenUrl(t.token) : monsterTokenUrl(t.token)}
                  alt=""
                  width={side}
                  height={side}
                  draggable={false}
                />
              </button>
            )
          })}
        </div>
      </div>
      {menu && (
        <div ref={menuRef} popover="manual" role="menu" className="bm-menu" aria-label={menuToken?.name}>
          <div className="bm-menu-title">{menuToken?.name}</div>
          <button
            type="button"
            role="menuitem"
            disabled={!menu.info}
            title={menu.info ? 'Show its stat sheet' : 'No stat sheet'}
            onClick={() => {
              if (menu.info) pinItemInfo(menu.info, menu.x, menu.y)
              setMenu(null)
            }}
          >
            Inspect
          </button>
        </div>
      )}
    </div>
  )
}
