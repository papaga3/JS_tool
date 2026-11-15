import ItemIcon from '../ItemIcon'
import MonsterToken from '../MonsterToken'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { ItemInfo } from '../../rules/itemInfo'
import { ItemInfoContext, PinItemInfoContext, type BindItemInfo, type PinItemInfo } from './ItemInfoContext'
import './ItemInfo.css'

type Shown = { info: ItemInfo; x: number; y: number; pinned: boolean }

const HOVER_DELAY_MS = 250
const OFFSET_PX = 14
const MARGIN_PX = 8

/**
 * One shared item info window for the whole app.
 * - Hover an item: a tooltip appears near the pointer after a short delay; leaving hides it.
 * - Right-click an item: the window is pinned like a context menu until you click elsewhere,
 *   scroll, or press Escape.
 * - Keyboard focus on an item also shows it.
 * Rendered as a popover so it sits in the top layer, above the shop's modal <dialog>.
 */
export default function ItemInfoProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<Shown | null>(null)
  const popupRef = useRef<HTMLDivElement>(null)
  const pinnedRef = useRef(false)
  const pointerRef = useRef({ x: 0, y: 0 })
  const timerRef = useRef<number | undefined>(undefined)

  const close = useCallback(() => {
    window.clearTimeout(timerRef.current)
    pinnedRef.current = false
    setShown(null)
  }, [])

  // Stable across renders, so components using it don't re-render when the window opens/closes.
  const bind = useCallback<BindItemInfo>(
    (info) => ({
      className: 'has-item-info',
      tabIndex: 0,
      onMouseEnter: (e) => {
        if (pinnedRef.current) return
        pointerRef.current = { x: e.clientX, y: e.clientY }
        window.clearTimeout(timerRef.current)
        timerRef.current = window.setTimeout(
          () => setShown({ info, ...pointerRef.current, pinned: false }),
          HOVER_DELAY_MS,
        )
      },
      onMouseMove: (e) => {
        pointerRef.current = { x: e.clientX, y: e.clientY }
      },
      onMouseLeave: () => {
        window.clearTimeout(timerRef.current)
        if (!pinnedRef.current) setShown(null)
      },
      onContextMenu: (e) => {
        e.preventDefault()
        window.clearTimeout(timerRef.current)
        pinnedRef.current = true
        setShown({ info, x: e.clientX, y: e.clientY, pinned: true })
      },
      onFocus: (e) => {
        // Only the item itself, not buttons inside it.
        if (pinnedRef.current || e.target !== e.currentTarget) return
        const r = e.currentTarget.getBoundingClientRect()
        setShown({ info, x: r.left, y: r.bottom - OFFSET_PX + 4, pinned: false })
      },
      onBlur: () => {
        if (!pinnedRef.current) setShown(null)
      },
    }),
    [],
  )

  const pin = useCallback<PinItemInfo>((info, x, y) => {
    window.clearTimeout(timerRef.current)
    pinnedRef.current = true
    setShown({ info, x, y, pinned: true })
  }, [])

  // Show/position the popover (re-showing puts it on top of any open modal dialog).
  useLayoutEffect(() => {
    const el = popupRef.current
    if (!el) return
    if (!shown) {
      if (el.matches(':popover-open')) el.hidePopover()
      return
    }
    if (el.matches(':popover-open')) el.hidePopover()
    el.showPopover()
    const { width, height } = el.getBoundingClientRect()
    let left = shown.x + OFFSET_PX
    let top = shown.y + OFFSET_PX
    if (left + width > window.innerWidth - MARGIN_PX) left = shown.x - width - OFFSET_PX
    if (top + height > window.innerHeight - MARGIN_PX) top = shown.y - height - OFFSET_PX
    el.style.left = `${Math.max(MARGIN_PX, left)}px`
    el.style.top = `${Math.max(MARGIN_PX, top)}px`
  }, [shown])

  // Pinned: click outside or Escape closes it. Any: scrolling closes it.
  useEffect(() => {
    if (!shown) return
    const onPointerDown = (e: PointerEvent) => {
      if (shown.pinned && !popupRef.current?.contains(e.target as Node)) close()
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (shown.pinned) {
        // Don't let Escape also close the shop dialog.
        e.preventDefault()
        e.stopPropagation()
      }
      close()
    }
    const onScroll = () => close()
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [shown, close])

  useEffect(() => () => window.clearTimeout(timerRef.current), [])

  return (
    <ItemInfoContext.Provider value={bind}>
      <PinItemInfoContext.Provider value={pin}>{children}</PinItemInfoContext.Provider>
      <div
        ref={popupRef}
        popover="manual"
        role="tooltip"
        id="item-info"
        className={`item-info${shown?.pinned ? ' item-info-pinned' : ''}`}
      >
        {shown && (
          <>
            <div className="item-info-head">
              {shown.info.token ? (
                <MonsterToken token={shown.info.token} size={64} />
              ) : (
                shown.info.icon && <ItemIcon category={shown.info.icon.category} itemKey={shown.info.icon.key} size={36} />
              )}
              <div className="item-info-title">{shown.info.title}</div>
            </div>
            <div className="item-info-subtitle">{shown.info.subtitle}</div>
            <dl>
              {shown.info.lines.map((l, i) => (
                <div key={i}>
                  <dt>{l.label}</dt>
                  <dd>{l.value}</dd>
                </div>
              ))}
            </dl>
            {shown.info.notes.map((n, i) => (
              <p key={i} className={n.warn ? 'item-info-warn' : undefined}>
                {n.text}
              </p>
            ))}
          </>
        )}
      </div>
    </ItemInfoContext.Provider>
  )
}
