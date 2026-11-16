import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { useWorld } from '../game/WorldContext'
import { useHeroActions } from '../game/HeroActionsContext'
import { hexKey, hexK, hexToPixel, pixelToHex, sameHex, type Hex } from '../rules/hex'
import { findTerrain, type Sprite } from '../rules/terrains'
import { heroTokenUrl } from '../rules/tokens'
import { featureSprite, FEATURE_MARKERS, WORLD_SHEETS } from '../rules/worldSprites'
import { knownHexes, zoneOf, type WorldState } from '../rules/world'
import './WorldMapView.css'

const BASE_RADIUS = 20
const MIN_ZOOM = 0.35
const MAX_ZOOM = 3

const assetUrl = (path: string) => `${import.meta.env.BASE_URL.replace(/\/?$/, '/')}assets/${path}`

/** Loads images once; the returned map gains each image when it has loaded (which redraws). */
function useImages(urls: readonly string[]): Map<string, HTMLImageElement> {
  const [images, setImages] = useState(() => new Map<string, HTMLImageElement>())
  const requested = useRef(new Set<string>())
  useEffect(() => {
    for (const url of urls) {
      if (requested.current.has(url)) continue
      requested.current.add(url)
      const img = new Image()
      img.onload = () => setImages((m) => new Map(m).set(url, img))
      img.src = url
    }
  }, [urls])
  return images
}

function hexPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.beginPath()
  for (let n = 0; n < 6; n++) {
    const a = (Math.PI / 180) * (60 * n - 30)
    const x = cx + r * Math.cos(a)
    const y = cy + r * Math.sin(a)
    if (n === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.closePath()
}

function drawSprite(ctx: CanvasRenderingContext2D, img: HTMLImageElement | undefined, s: Sprite, cx: number, cy: number, width: number) {
  if (!img?.complete || !img.naturalWidth) return
  const scale = width / s.w
  const h = s.h * scale
  ctx.drawImage(img, s.x, s.y, s.w, s.h, cx - width / 2, cy - h / 2, width, h)
}

type View = { x: number; y: number; zoom: number }

/**
 * The world map (DESIGN_NOTES "Wilderness adventures and the world map"): generated hexes with their terrain
 * colour and sprite, a feature on top, and the hero's token on top of that. Drag to pan, wheel to zoom,
 * click a hex to see it. `side` is shown in the panel under the hex details (travel, features…).
 */
export default function WorldMapView({ side }: { side?: (selected: Hex | null) => ReactNode }) {
  const { world, revealArea } = useWorld()
  const heroActions = useHeroActions()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<View>({ x: 0, y: 0, zoom: 1 })
  const [selected, setSelected] = useState<Hex | null>(null)
  const [canvasSize, setCanvasSize] = useState({ w: 600, h: 400 })
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null)

  const heroToken = heroTokenUrl(heroActions.current()?.combatProfile().token)
  const urls = useMemo(() => [...WORLD_SHEETS.map(assetUrl), heroToken], [heroToken])
  const images = useImages(urls)

  // Fit the canvas to its box.
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setCanvasSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const radius = BASE_RADIUS * view.zoom
  const heroHex = world?.hero
  // Centre on the hero when a world appears (first load or a new game), not on every move.
  const seed = world?.seed ?? null
  const [centredSeed, setCentredSeed] = useState<number | null>(null)
  if (heroHex && seed !== centredSeed) {
    setCentredSeed(seed)
    const p = hexToPixel(heroHex, BASE_RADIUS)
    setView((v) => ({ ...v, x: -p.x * v.zoom, y: -p.y * v.zoom }))
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !world) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.round(canvasSize.w * dpr)
    canvas.height = Math.round(canvasSize.h * dpr)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, canvasSize.w, canvasSize.h)
    const ox = canvasSize.w / 2 + view.x
    const oy = canvasSize.h / 2 + view.y
    const sheet = images.get(assetUrl(WORLD_SHEETS[0]))
    const spriteW = radius * Math.sqrt(3) * 0.92
    for (const { hex, data } of knownHexes(world)) {
      const p = hexToPixel(hex, radius)
      const cx = ox + p.x
      const cy = oy + p.y
      if (cx < -radius * 2 || cy < -radius * 2 || cx > canvasSize.w + radius * 2 || cy > canvasSize.h + radius * 2) continue
      const t = findTerrain(data.t)
      hexPath(ctx, cx, cy, radius)
      ctx.fillStyle = t?.world?.color ?? '#999'
      ctx.fill()
      ctx.strokeStyle = 'rgba(43, 33, 24, 0.25)'
      ctx.lineWidth = 1
      ctx.stroke()
      if (t?.world?.sprite && radius >= 9) drawSprite(ctx, images.get(assetUrl(t.world.sprite.sheet)) ?? sheet, t.world.sprite, cx, cy, spriteW * 0.8)
      if (data.f) {
        const fs = featureSprite(data.f)
        if (fs) drawSprite(ctx, images.get(assetUrl(fs.sheet)), fs, cx, cy, spriteW)
        else {
          const m = FEATURE_MARKERS[data.f.type]
          ctx.beginPath()
          ctx.arc(cx, cy, radius * 0.45, 0, Math.PI * 2)
          // A fully explored dungeon is marked complete (user): grey, with a tick.
          const done = data.f.type === 'dungeon' && data.f.complete
          ctx.fillStyle = done ? '#7a7a7a' : m.color
          ctx.fill()
          ctx.fillStyle = '#fff'
          ctx.font = `bold ${Math.round(radius * 0.6)}px sans-serif`
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(done ? '✓' : m.letter, cx, cy + 1)
        }
      }
    }
    if (selected) {
      const p = hexToPixel(selected, radius)
      hexPath(ctx, ox + p.x, oy + p.y, radius - 1)
      ctx.strokeStyle = '#a33'
      ctx.lineWidth = 3
      ctx.stroke()
    }
    const hp = hexToPixel(world.hero, radius)
    const tok = images.get(heroToken)
    if (tok?.complete && tok.naturalWidth) {
      const size = radius * 1.5
      ctx.drawImage(tok, ox + hp.x - size / 2, oy + hp.y - size / 2, size, size)
    }
  }, [world, view, radius, selected, canvasSize, images, heroToken])

  const toHex = (clientX: number, clientY: number): Hex | null => {
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect) return null
    return pixelToHex(clientX - rect.left - canvasSize.w / 2 - view.x, clientY - rect.top - canvasSize.h / 2 - view.y, radius)
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false }
  }
  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true
    if (d.moved) setView((v) => ({ ...v, x: d.vx + dx, y: d.vy + dy }))
  }
  const onPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const d = drag.current
    drag.current = null
    if (d && !d.moved) {
      const h = toHex(e.clientX, e.clientY)
      setSelected(h && world?.hexes[hexKey(h)] ? h : null)
    }
  }
  // Wheel zoom around the pointer (a native listener: React's wheel listener is passive).
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = canvas.getBoundingClientRect()
      const px = e.clientX - rect.left - canvas.clientWidth / 2
      const py = e.clientY - rect.top - canvas.clientHeight / 2
      setView((v) => {
        const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)))
        const k = zoom / v.zoom
        return { zoom, x: px - (px - v.x) * k, y: py - (py - v.y) * k }
      })
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    return () => canvas.removeEventListener('wheel', onWheel)
  }, [])

  const centerOnHero = () => {
    if (!world) return
    const p = hexToPixel(world.hero, radius)
    setView((v) => ({ ...v, x: -p.x, y: -p.y }))
  }

  if (!world) return <div className="map-canvas world-map"><p className="view-empty">Making the world…</p></div>

  return (
    <div className="world-map-view">
      <div className="world-map-canvas" ref={wrapRef}>
        <canvas
          ref={canvasRef}
          style={{ width: canvasSize.w, height: canvasSize.h }}
          aria-label="World map"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
        />
        <div className="world-map-tools">
          <button type="button" onClick={centerOnHero}>Centre on hero</button>
        </div>
      </div>
      <aside className="world-map-side">
        <HexDetails world={world} hex={selected} />
        {side?.(selected)}
        <RevealTool selected={selected} onReveal={revealArea} />
      </aside>
    </div>
  )
}

function HexDetails({ world, hex }: { world: WorldState; hex: Hex | null }) {
  if (!hex) return <p className="world-hint">Click a hex to see it. Drag to move the map; scroll to zoom.</p>
  const data = world.hexes[hexKey(hex)]
  const t = data ? findTerrain(data.t) : undefined
  return (
    <section className="world-hex-details">
      <h3>{t?.name ?? 'Unknown'}{sameHex(hex, world.hero) ? ' (you are here)' : ''}</h3>
      <p className="world-coords">
        ({hex.i}, {hex.j}, {hexK(hex)}) · {zoneOf(world, hex)} zone
      </p>
      {t && <p>{t.description}</p>}
      {data?.f && (
        <p>
          <strong>{data.f.name}</strong>
          {data.f.details.length > 0 && <> {data.f.details.join(' ')}</>}
        </p>
      )}
    </section>
  )
}

/** DM tool: generate the terrain around any hex (user: reveal parts of the map far from the hero). */
function RevealTool({ selected, onReveal }: { selected: Hex | null; onReveal: (center: Hex, r: number) => void }) {
  const [open, setOpen] = useState(false)
  const [i, setI] = useState('0')
  const [j, setJ] = useState('0')
  const [r, setR] = useState('5')
  const valid = [i, j, r].every((v) => /^-?\d+$/.test(v.trim())) && Number(r) >= 0 && Number(r) <= 60
  if (!open)
    return (
      <button type="button" className="world-dm-toggle" onClick={() => setOpen(true)}>
        DM: reveal an area…
      </button>
    )
  return (
    <fieldset className="world-dm">
      <legend>DM: reveal an area</legend>
      <label>
        i <input value={i} onChange={(e) => setI(e.target.value)} size={4} />
      </label>
      <label>
        j <input value={j} onChange={(e) => setJ(e.target.value)} size={4} />
      </label>
      <label>
        radius <input value={r} onChange={(e) => setR(e.target.value)} size={3} />
      </label>
      <div>
        {selected && (
          <button type="button" onClick={() => { setI(String(selected.i)); setJ(String(selected.j)) }}>
            Use selected hex
          </button>
        )}
        <button type="button" disabled={!valid} onClick={() => onReveal({ i: Number(i), j: Number(j) }, Number(r))}>
          Reveal
        </button>
        <button type="button" onClick={() => setOpen(false)}>Close</button>
      </div>
    </fieldset>
  )
}
