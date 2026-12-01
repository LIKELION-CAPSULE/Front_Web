import { useCallback, useLayoutEffect, useMemo, useRef, type DragEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject } from 'react'
import { appZoom } from '@/shared/lib/app-zoom'
import {
  anchoredMaxScale, avoidBoxes, clampPoint, clampScale, dragScale, loadSelfTileRatio, loadSelfTileScale, pointFromRatio, pressEnded, ratioFromPoint, resizedOrigin,
  roundScale, saveSelfTileRatio, saveSelfTileScale, scaleLimits, selfTileAnnouncement, selfTilePlaceLabel, selfTileScaleAnnouncement, setLiveText, snapPoint,
  stepScale, stepTile, tileBounds,
  type Box, type Bounds, type Point, type Ratio, type ResizeEdge, type ScaleLimits, type ScaleOutcome, type Size, type StepOutcome,
} from './self-tile-position'

/** A press that moves less than this (screen px) is a click, not a drag. Fingers shake more than a mouse. */
const DRAG_START_PX = 5
const TOUCH_DRAG_START_PX = 8
/** Arrow key step (CSS px); with Shift a big step. */
export const KEY_STEP = 16
export const KEY_STEP_BIG = 64
/** How long the tile eases into its place after a drop or a key step (CSS `[data-settling]`; none under reduced motion). */
const SETTLE_MS = 220

/** Where the tile is going to rest: the written `left` / `top` (the eased `offsetLeft` lags behind a key held down). */
function restingPoint(tile: HTMLElement): Point {
  const x = Number.parseFloat(tile.style.left)
  const y = Number.parseFloat(tile.style.top)
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : { x: tile.offsetLeft, y: tile.offsetTop }
}

/** The stage's custom property the stylesheet multiplies the tile's default size (and the notices' offset) by. */
const SCALE_PROPERTY = '--self-scale'

type Measure = { tile: Size; bounds: Bounds; boxes: Box[] }
type ResizeState = { pointerId: number; startX: number; startY: number; edge: ResizeEdge; origin: Point; start: Size; base: Size; limits: ScaleLimits; stage: Size; zoom: number; scale: number; initial: number }
type DragState = { pointerId: number; startX: number; startY: number; origin: Point; moved: boolean; threshold: number; zoom: number; bounds: Bounds }

/**
 * The 「나」 tile that can be taken and put anywhere on the stage (self-tile-position.ts has the rules). Pointer
 * (mouse, touch, pen) drag with a small dead zone, so a plain click stays a click; arrow keys on the focused tile.
 * Only `left` / `top` are written, straight on the element (no re-render while dragging); the stylesheet's top-right
 * corner stays the place of a tile that was never moved. The place is remembered in this browser as a ratio and fitted
 * again whenever the stage or the tile changes size (window, chat panel, full screen).
 *
 * `obstacles` are the elements to stay clear of when the tile comes to rest (the dock, the 친밀도 card); while
 * it is being dragged it only stays inside the stage. `active`: the tile is on screen (the hook runs before the
 * page's early returns, so the tile mounts later than the hook).
 *
 * Keys: arrows (Shift = big step) step over the card / dock instead of bouncing off them and say where the tile is
 * (`liveRef`); Home puts it back in its default corner.
 *
 * Size (2026-12-01): `resizeHandle(edge)` gives the props of a corner handle (bottom left / right): dragging it scales the tile
 * with its proportions kept, the opposite corner staying put; + / − on the focused tile do the same
 * from the keyboard, 0 or a double click on a handle puts the default size back. The size is one number (the scale of the
 * stylesheet's default size, `--self-scale` on the stage), remembered apart from the place and held between a least width
 * and a share of the stage (self-tile-position.ts `scaleLimits`).
 *
 * Returns `{ tile, resizeHandle }`: spread `tile` on the tile; `resizeHandle(edge)` on each handle inside it.
 */
export function useDraggableSelfTile({ stageRef, tileRef, liveRef, obstacles, active }: {
  stageRef: RefObject<HTMLElement | null>
  tileRef: RefObject<HTMLElement | null>
  /** An `aria-live="polite"` element (outside the tile) that gets the key steps' place / boundary sentences. */
  liveRef?: RefObject<HTMLElement | null>
  obstacles: () => readonly (Element | null | undefined)[]
  active: boolean
}) {
  const ratio = useRef<Ratio | null>(null)
  const loaded = useRef(false)
  /** The size the user chose (scale of the default); what is drawn is this held inside the stage's limits. */
  const scale = useRef<number | null>(null)
  const resize = useRef<ResizeState | null>(null)
  const drag = useRef<DragState | null>(null)
  const swallowClick = useRef(false)
  const settleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const obstaclesRef = useRef(obstacles)
  useLayoutEffect(() => { obstaclesRef.current = obstacles }, [obstacles])

  const measure = useCallback((): Measure | null => {
    const stage = stageRef.current
    const tile = tileRef.current
    if (!stage || !tile || stage.offsetWidth === 0 || tile.offsetWidth === 0) return null
    const zoom = appZoom()
    const origin = stage.getBoundingClientRect()
    const size = { w: tile.offsetWidth, h: tile.offsetHeight }
    const boxes = obstaclesRef.current().flatMap((element) => {
      if (!element) return []
      const rect = element.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0 ? [{ x: (rect.left - origin.left) / zoom, y: (rect.top - origin.top) / zoom, w: rect.width / zoom, h: rect.height / zoom }] : []
    })
    return { tile: size, bounds: tileBounds({ w: stage.offsetWidth, h: stage.offsetHeight }, size), boxes }
  }, [stageRef, tileRef])

  /** The scale now written on the stage (1 = the default size). */
  const appliedScale = useCallback(() => {
    const value = Number.parseFloat(stageRef.current?.style.getPropertyValue(SCALE_PROPERTY) ?? '')
    return Number.isFinite(value) && value > 0 ? value : 1
  }, [stageRef])

  /** The tile's default size on this stage (its drawn size divided by the scale it is drawn at), and the stage's own size. */
  const baseAndStage = useCallback((): { base: Size; stage: Size; limits: ScaleLimits } | null => {
    const stage = stageRef.current
    const tile = tileRef.current
    if (!stage || !tile || stage.offsetWidth === 0 || tile.offsetWidth === 0) return null
    const applied = appliedScale()
    const base = { w: tile.offsetWidth / applied, h: tile.offsetHeight / applied }
    const size = { w: stage.offsetWidth, h: stage.offsetHeight }
    return { base, stage: size, limits: scaleLimits(base, size) }
  }, [stageRef, tileRef, appliedScale])

  /** Draws the tile at `value` (a number held inside the stage's limits). */
  const writeScale = useCallback((value: number) => {
    const stage = stageRef.current
    if (!stage) return
    if (Math.abs(value - 1) < 0.001) stage.style.removeProperty(SCALE_PROPERTY)
    else stage.style.setProperty(SCALE_PROPERTY, String(roundScale(value)))
  }, [stageRef])

  const place = useCallback((point: Point, settle = false) => {
    const tile = tileRef.current
    if (!tile) return
    window.clearTimeout(settleTimer.current)
    if (settle) {
      tile.dataset.settling = ''
      settleTimer.current = setTimeout(() => { delete tile.dataset.settling }, SETTLE_MS)
    } else {
      delete tile.dataset.settling
    }
    tile.dataset.placed = ''
    tile.style.right = 'auto'
    tile.style.left = `${Math.round(point.x * 10) / 10}px`
    tile.style.top = `${Math.round(point.y * 10) / 10}px`
  }, [tileRef])

  /** Back to the stylesheet's corner (never moved). */
  const unplace = useCallback(() => {
    const tile = tileRef.current
    if (!tile) return
    delete tile.dataset.placed
    tile.style.removeProperty('left')
    tile.style.removeProperty('top')
    tile.style.removeProperty('right')
  }, [tileRef])

  /** The remembered place on the stage as it is now (also what a resize, the chat panel or full screen call). */
  const refit = useCallback(() => {
    if (drag.current?.moved) return
    if (!loaded.current) {
      ratio.current = loadSelfTileRatio()
      scale.current = loadSelfTileScale()
      loaded.current = true
    }
    if (resize.current) return
    // The chosen size, held inside what this stage allows now (a smaller stage draws it smaller; it is not forgotten).
    const wanted = scale.current ?? 1
    const fit = baseAndStage()
    if (fit) writeScale(clampScale(wanted, fit.limits))
    if (!ratio.current) { unplace(); return }
    const m = measure()
    if (!m) return
    place(avoidBoxes(pointFromRatio(ratio.current, m.bounds), m.tile, m.boxes, m.bounds))
  }, [measure, place, unplace, writeScale, baseAndStage])

  useLayoutEffect(() => {
    if (!active) return
    refit()
    const stage = stageRef.current
    const tile = tileRef.current
    // The dock settles into its new width a moment after the stage resized (compact mode): fit once more then.
    let later: ReturnType<typeof setTimeout> | undefined
    const onChange = () => {
      refit()
      window.clearTimeout(later)
      later = setTimeout(refit, 150)
    }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onChange)
    if (observer) {
      if (stage) observer.observe(stage)
      if (tile) observer.observe(tile)
    }
    window.addEventListener('resize', onChange)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', onChange)
      window.clearTimeout(later)
      window.clearTimeout(settleTimer.current)
    }
  }, [active, refit, stageRef, tileRef])

  /** Rests the tile at `point` (clear of the dock and the control), remembers it. */
  const settleAt = useCallback((point: Point, snap: boolean) => {
    const m = measure()
    if (!m) return
    const clamped = clampPoint(point, m.bounds)
    const final = avoidBoxes(snap ? snapPoint(clamped, m.bounds) : clamped, m.tile, m.boxes, m.bounds)
    place(final, true)
    ratio.current = ratioFromPoint(final, m.bounds)
    loaded.current = true
    saveSelfTileRatio(ratio.current)
  }, [measure, place])

  // A press that ends outside the tile (before the drag started, so nothing was captured yet) never reaches the tile's
  // own pointerup: the window hears it, and a later re-entry cannot continue a drag nobody holds.
  const onWindowEndRef = useRef<(event: globalThis.PointerEvent) => void>(() => {})
  const onWindowEnd = useCallback((event: globalThis.PointerEvent) => onWindowEndRef.current(event), [])
  useLayoutEffect(() => () => {
    window.removeEventListener('pointerup', onWindowEnd)
    window.removeEventListener('pointercancel', onWindowEnd)
  }, [onWindowEnd])

  /** Ends the press `pointerId` started (pointer up / cancel anywhere, lost capture, or a move with no button down). */
  const finish = useCallback((pointerId: number) => {
    const state = drag.current
    if (!state || state.pointerId !== pointerId) return
    drag.current = null
    window.removeEventListener('pointerup', onWindowEnd)
    window.removeEventListener('pointercancel', onWindowEnd)
    const tile = tileRef.current
    if (!state.moved || !tile) return
    delete tile.dataset.dragging
    try { if (tile.hasPointerCapture(pointerId)) tile.releasePointerCapture(pointerId) } catch { /* Already released. */ }
    // The click that follows a drag's release is not a click on the tile.
    swallowClick.current = true
    setTimeout(() => { swallowClick.current = false }, 0)
    settleAt({ x: tile.offsetLeft, y: tile.offsetTop }, true)
  }, [settleAt, tileRef, onWindowEnd])
  useLayoutEffect(() => { onWindowEndRef.current = (event) => finish(event.pointerId) }, [finish])

  const announce = useCallback((outcome: StepOutcome | 'home', point: Point, bounds: Bounds) => {
    const live = liveRef?.current
    if (!live) return
    setLiveText(live, selfTileAnnouncement(outcome, selfTilePlaceLabel(point, bounds)))
  }, [liveRef])

  const announceScale = useCallback((outcome: ScaleOutcome, value: number) => {
    const live = liveRef?.current
    if (live) setLiveText(live, selfTileScaleAnnouncement(outcome, value))
  }, [liveRef])

  /** Remembers `value` as the chosen size (1 forgets it). */
  const rememberScale = useCallback((value: number) => {
    scale.current = Math.abs(value - 1) < 0.001 ? null : roundScale(value)
    loaded.current = true
    saveSelfTileScale(scale.current)
  }, [])

  /** Rests the tile after a size change: held inside the stage, clear of the dock and the card, place remembered. */
  const settleSized = useCallback((point: Point) => {
    const m = measure()
    if (!m) return
    const final = avoidBoxes(clampPoint(point, m.bounds), m.tile, m.boxes, m.bounds)
    place(final, true)
    ratio.current = ratioFromPoint(final, m.bounds)
    saveSelfTileRatio(ratio.current)
  }, [measure, place])

  /** One + / − / 0 key. */
  const keyResize = useCallback((tile: HTMLElement, key: 'bigger' | 'smaller' | 'default') => {
    const fit = baseAndStage()
    if (!fit) return
    const current = appliedScale()
    const origin = tile.dataset.placed !== undefined ? restingPoint(tile) : { x: tile.offsetLeft, y: tile.offsetTop }
    const start = { w: tile.offsetWidth, h: tile.offsetHeight }
    if (key === 'default') {
      rememberScale(1)
      writeScale(1)
      refit()
      announceScale('default', 1)
      return
    }
    const next = stepScale(current, key === 'bigger' ? 1 : -1, false, fit.limits)
    if (Math.abs(next - current) < 0.001) { announceScale(key === 'bigger' ? 'largest' : 'smallest', current); return }
    writeScale(next)
    rememberScale(next)
    const size = { w: fit.base.w * next, h: fit.base.h * next }
    // It grows and shrinks from the side of the stage it is nearer to: a tile in the right half keeps its right edge (the default
    // corner stays the corner), one in the left half keeps its left edge.
    const nearRight = origin.x + start.w / 2 > fit.stage.w / 2
    settleSized(nearRight ? resizedOrigin(origin, start, size, 'left') : origin)
    announceScale('resized', next)
  }, [appliedScale, announceScale, baseAndStage, refit, rememberScale, settleSized, writeScale])

  const finishResize = useCallback((pointerId: number) => {
    const state = resize.current
    if (!state || state.pointerId !== pointerId) return
    resize.current = null
    const tile = tileRef.current
    if (!tile) return
    delete tile.dataset.resizing
    // A press that did not move (the first half of a double click) changes nothing.
    if (Math.abs(state.scale - state.initial) < 0.001) return
    rememberScale(state.scale)
    settleSized(restingPoint(tile))
    announceScale('resized', state.scale)
  }, [announceScale, rememberScale, settleSized, tileRef])

  const resizeHandle = useCallback((edge: ResizeEdge) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0 || !event.isPrimary) return
      // The handle is inside the tile: its press is not the tile's drag.
      event.stopPropagation()
      const tile = tileRef.current
      const fit = baseAndStage()
      if (!tile || !fit) return
      event.preventDefault()
      const placed = tile.dataset.placed !== undefined
      resize.current = {
        pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, edge,
        origin: placed ? restingPoint(tile) : { x: tile.offsetLeft, y: tile.offsetTop },
        start: { w: tile.offsetWidth, h: tile.offsetHeight }, base: fit.base, limits: fit.limits, stage: fit.stage,
        zoom: appZoom(), scale: appliedScale(), initial: appliedScale(),
      }
      try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* The resize still follows the events it gets. */ }
      tile.dataset.resizing = ''
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const state = resize.current
      if (!state || state.pointerId !== event.pointerId) return
      if (pressEnded(event)) { finishResize(event.pointerId); return }
      const tile = tileRef.current
      if (!tile) return
      const asked = dragScale({
        edge: state.edge, base: state.base, start: state.start,
        dx: (event.clientX - state.startX) / state.zoom, dy: (event.clientY - state.startY) / state.zoom,
      })
      const room = anchoredMaxScale({ edge: state.edge, origin: state.origin, start: state.start, base: state.base, stage: state.stage })
      const next = clampScale(asked, { min: state.limits.min, max: Math.max(state.limits.min, Math.min(state.limits.max, room)) })
      state.scale = next
      writeScale(next)
      place(resizedOrigin(state.origin, state.start, { w: state.base.w * next, h: state.base.h * next }, state.edge))
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => finishResize(event.pointerId),
    onPointerCancel: (event: PointerEvent<HTMLElement>) => finishResize(event.pointerId),
    onLostPointerCapture: (event: PointerEvent<HTMLElement>) => finishResize(event.pointerId),
    // A double click puts the default size back (the press that starts it is a resize of 0 px).
    onDoubleClick: (event: MouseEvent<HTMLElement>) => {
      event.stopPropagation()
      const tile = tileRef.current
      if (tile) keyResize(tile, 'default')
    },
    // The tile's own click handling (none today) and its drag never see the handle's events.
    onClick: (event: MouseEvent<HTMLElement>) => event.stopPropagation(),
  }), [appliedScale, baseAndStage, finishResize, keyResize, place, tileRef, writeScale])

  const tile = useMemo(() => ({
    tabIndex: 0,
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0 || !event.isPrimary) return
      const m = measure()
      if (!m) return
      const tile = event.currentTarget
      drag.current = {
        pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
        origin: { x: tile.offsetLeft, y: tile.offsetTop }, moved: false, bounds: m.bounds,
        threshold: event.pointerType === 'touch' ? TOUCH_DRAG_START_PX : DRAG_START_PX, zoom: appZoom(),
      }
      window.addEventListener('pointerup', onWindowEnd)
      window.addEventListener('pointercancel', onWindowEnd)
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const state = drag.current
      if (!state || state.pointerId !== event.pointerId) return
      if (pressEnded(event)) { finish(event.pointerId); return }
      const screenDx = event.clientX - state.startX
      const screenDy = event.clientY - state.startY
      if (!state.moved) {
        if (Math.hypot(screenDx, screenDy) < state.threshold) return
        state.moved = true
        const tile = event.currentTarget
        // Keeps the gesture on the tile when the pointer outruns it or leaves the window; a pointer that is already gone throws.
        try { tile.setPointerCapture(event.pointerId) } catch { /* The drag still follows the pointer events it gets. */ }
        tile.dataset.dragging = ''
      }
      // Pointer movement is screen px; `left` / `top` are CSS px (the wide-window zoom, app-zoom.ts).
      place(clampPoint({ x: state.origin.x + screenDx / state.zoom, y: state.origin.y + screenDy / state.zoom }, state.bounds))
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => finish(event.pointerId),
    onPointerCancel: (event: PointerEvent<HTMLElement>) => finish(event.pointerId),
    onLostPointerCapture: (event: PointerEvent<HTMLElement>) => finish(event.pointerId),
    onClickCapture: (event: MouseEvent<HTMLElement>) => {
      if (!swallowClick.current) return
      swallowClick.current = false
      event.preventDefault()
      event.stopPropagation()
    },
    // The photo of me or the avatar is an image: its own drag-and-drop would take the gesture over.
    onDragStart: (event: DragEvent<HTMLElement>) => event.preventDefault(),
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (event.target !== event.currentTarget || event.altKey || event.ctrlKey || event.metaKey) return
      const m = measure()
      const tile = event.currentTarget
      if (event.key === 'Home') {
        event.preventDefault()
        if (!m) return
        // The default corner again (the stylesheet's top right); not remembered as a place.
        ratio.current = null
        loaded.current = true
        saveSelfTileRatio(null)
        unplace()
        announce('home', { x: m.bounds.maxX, y: m.bounds.minY }, m.bounds)
        return
      }
      // Size: + (or =) bigger, − (or _) smaller, 0 the default size.
      const sizeKey = event.key === '+' || event.key === '=' ? 'bigger' : event.key === '-' || event.key === '_' ? 'smaller' : event.key === '0' ? 'default' : null
      if (sizeKey) {
        event.preventDefault()
        keyResize(tile, sizeKey)
        return
      }
      const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
      if (!direction) return
      event.preventDefault()
      if (!m) return
      const step = event.shiftKey ? KEY_STEP_BIG : KEY_STEP
      const result = stepTile(restingPoint(tile), direction[0]! * step, direction[1]! * step, m.tile, m.boxes, m.bounds)
      if (result.outcome === 'edge' || result.outcome === 'blocked') { announce(result.outcome, result.point, m.bounds); return }
      place(result.point, true)
      ratio.current = ratioFromPoint(result.point, m.bounds)
      loaded.current = true
      saveSelfTileRatio(ratio.current)
      announce(result.outcome, result.point, m.bounds)
    },
  }), [measure, place, unplace, finish, onWindowEnd, announce, keyResize])

  return { tile, resizeHandle }
}
