import { useCallback, useLayoutEffect, useMemo, useRef, type DragEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject } from 'react'
import { appZoom } from '@/shared/lib/app-zoom'
import {
  avoidBoxes, clampPoint, loadSelfTileRatio, pointFromRatio, pressEnded, ratioFromPoint, saveSelfTileRatio, selfTileAnnouncement,
  selfTilePlaceLabel, setLiveText, snapPoint, stepTile, tileBounds,
  type Box, type Bounds, type Point, type Ratio, type Size, type StepOutcome,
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

type Measure = { tile: Size; bounds: Bounds; boxes: Box[] }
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
      loaded.current = true
    }
    if (!ratio.current) { unplace(); return }
    const m = measure()
    if (!m) return
    place(avoidBoxes(pointFromRatio(ratio.current, m.bounds), m.tile, m.boxes, m.bounds))
  }, [measure, place, unplace])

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

  return useMemo(() => ({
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
  }), [measure, place, unplace, finish, onWindowEnd, announce])
}
