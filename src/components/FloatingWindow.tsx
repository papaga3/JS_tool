import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { clampRect, type Rect } from '../rules/windowRect'
import './FloatingWindow.css'

type Props = {
  title: string
  /** Hidden windows stay mounted (their state and effects keep running), just not displayed. */
  open: boolean
  rect: Rect
  /** Called once at the end of a drag or resize (and when the browser window shrinks). */
  onRectChange: (rect: Rect) => void
  onClose: () => void
  children: ReactNode
}

/** Which edges a resize handle moves. */
type Edge = 'e' | 's' | 'se' | 'w' | 'sw'
type Gesture = { kind: 'move' } | { kind: 'resize'; edge: Edge }

const viewport = () => ({ width: window.innerWidth, height: window.innerHeight })

/**
 * A free-floating window above the page: drag it by the title bar, resize it from the left, right and
 * bottom edges and corners (pointer events, so touch works too). The position is kept on screen.
 */
export default function FloatingWindow({ title, open, rect, onRectChange, onClose, children }: Props) {
  // While dragging, the live rect is local so the parent (and its autosave) isn't updated every frame.
  const [live, setLive] = useState<Rect | null>(null)
  const start = useRef<{ gesture: Gesture; x: number; y: number; rect: Rect } | null>(null)
  const shown = live ?? rect

  // Keep the window reachable when the browser window shrinks.
  const latest = useRef({ rect, onRectChange })
  useEffect(() => {
    latest.current = { rect, onRectChange }
  })
  useEffect(() => {
    const onResize = () => {
      const { rect: r, onRectChange: change } = latest.current
      const next = clampRect(r, viewport())
      if (next.x !== r.x || next.y !== r.y || next.width !== r.width || next.height !== r.height) change(next)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const begin = (gesture: Gesture, e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return
    if (gesture.kind === 'move' && (e.target as HTMLElement).closest('button')) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    start.current = { gesture, x: e.clientX, y: e.clientY, rect: shown }
  }
  const move = (e: ReactPointerEvent<HTMLElement>) => {
    const s = start.current
    if (!s) return
    const dx = e.clientX - s.x
    const dy = e.clientY - s.y
    const r = s.rect
    let next: Rect
    if (s.gesture.kind === 'move') next = { ...r, x: r.x + dx, y: r.y + dy }
    else {
      const { edge } = s.gesture
      next = { ...r }
      if (edge.includes('e')) next.width = r.width + dx
      if (edge.includes('s')) next.height = r.height + dy
      if (edge.includes('w')) {
        // Grow to the left: the right edge stays put (after the minimum width is applied).
        next.width = r.width - dx
        next = { ...next, x: r.x + r.width - clampRect(next, viewport()).width }
      }
    }
    setLive(clampRect(next, viewport()))
  }
  const end = () => {
    if (!start.current) return
    start.current = null
    if (live) onRectChange(live)
    setLive(null)
  }
  const handlers = { onPointerMove: move, onPointerUp: end, onPointerCancel: end }

  return (
    <section
      className={`floating-window${live ? ' floating-window-busy' : ''}`}
      hidden={!open}
      aria-label={title}
      style={{ left: shown.x, top: shown.y, width: shown.width, height: shown.height }}
    >
      <header className="fw-titlebar" onPointerDown={(e) => begin({ kind: 'move' }, e)} {...handlers}>
        <span className="fw-title">{title}</span>
        <button type="button" className="fw-close" onClick={onClose} aria-label={`Hide ${title}`} title="Hide">
          ×
        </button>
      </header>
      <div className="fw-body">{children}</div>
      {(['e', 's', 'se', 'w', 'sw'] as const).map((edge) => (
        <div
          key={edge}
          className={`fw-resize fw-resize-${edge}`}
          aria-hidden="true"
          onPointerDown={(e) => begin({ kind: 'resize', edge }, e)}
          {...handlers}
        />
      ))}
    </section>
  )
}
