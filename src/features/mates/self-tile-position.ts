/*
 * Where the call screen's 「나」 tile sits when the user moved it (user decision 2026-12-01): anywhere on the stage,
 * never over the dock or the 「말 걸기」 control, never outside the stage. Pure geometry + this browser's memory of the
 * place; the pointer / keyboard handling is use-draggable-self-tile.ts.
 *
 * All numbers are CSS px inside the stage (the stage's top-left is 0,0), the space `left` / `top` are written in.
 *
 * The place is remembered as a RATIO of the free range, not as px: 0 = the stage's left / top margin, 1 = the right /
 * bottom margin. A window resize, the chat panel opening or full screen then keep the tile where it was relative to
 * the stage, and it can never end up outside it.
 */

export type Size = { w: number; h: number }
export type Point = { x: number; y: number }
export type Box = { x: number; y: number; w: number; h: number }
export type Ratio = { fx: number; fy: number }
export type Bounds = { minX: number; maxX: number; minY: number; maxY: number }

/** The stage margin: the same 12px the tile has in its default corner (connections.css). */
export const SELF_TILE_MARGIN = 12
/** Clear space kept around the dock and the 「말 걸기」 control. */
export const SELF_TILE_GAP = 10
/** A drop this close to a stage margin sticks to it (per axis, so the corners come out of it). */
export const SELF_TILE_SNAP = 24
/** The default corner (top right), as a ratio. */
export const SELF_TILE_DEFAULT: Ratio = { fx: 1, fy: 0 }

export const SELF_TILE_KEY = 'capsule-self-tile-pos:v1'

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** Where the tile's top-left may be: the stage minus the margin all round (a stage too small for it pins to the margin). */
export function tileBounds(stage: Size, tile: Size, margin = SELF_TILE_MARGIN): Bounds {
  const minX = margin
  const minY = margin
  return { minX, minY, maxX: Math.max(minX, stage.w - tile.w - margin), maxY: Math.max(minY, stage.h - tile.h - margin) }
}

export function clampPoint(point: Point, bounds: Bounds): Point {
  return { x: clamp(point.x, bounds.minX, bounds.maxX), y: clamp(point.y, bounds.minY, bounds.maxY) }
}

export function pointFromRatio(ratio: Ratio, bounds: Bounds): Point {
  return {
    x: bounds.minX + clamp(ratio.fx, 0, 1) * (bounds.maxX - bounds.minX),
    y: bounds.minY + clamp(ratio.fy, 0, 1) * (bounds.maxY - bounds.minY),
  }
}

/** A range of 0 (no room on that axis) keeps the default corner's value. */
export function ratioFromPoint(point: Point, bounds: Bounds): Ratio {
  const spanX = bounds.maxX - bounds.minX
  const spanY = bounds.maxY - bounds.minY
  return {
    fx: spanX > 0 ? clamp((point.x - bounds.minX) / spanX, 0, 1) : SELF_TILE_DEFAULT.fx,
    fy: spanY > 0 ? clamp((point.y - bounds.minY) / spanY, 0, 1) : SELF_TILE_DEFAULT.fy,
  }
}

/** A drop near a margin sticks to it, each axis on its own (so a drop near a corner takes the corner). */
export function snapPoint(point: Point, bounds: Bounds, threshold = SELF_TILE_SNAP): Point {
  const snapAxis = (value: number, min: number, max: number) =>
    value - min <= threshold ? min : max - value <= threshold ? max : value
  return { x: snapAxis(point.x, bounds.minX, bounds.maxX), y: snapAxis(point.y, bounds.minY, bounds.maxY) }
}

const overlaps = (point: Point, tile: Size, box: Box, gap: number) =>
  point.x < box.x + box.w + gap && point.x + tile.w + gap > box.x &&
  point.y < box.y + box.h + gap && point.y + tile.h + gap > box.y

/** The least clear space accepted when keeping the full gap would throw the tile far (see `avoidBoxes`). */
export const SELF_TILE_MIN_GAP = 2

const travel = (from: Point, to: Point) => Math.abs(from.x - to.x) + Math.abs(from.y - to.y)

function resolveBoxes(point: Point, tile: Size, boxes: readonly Box[], bounds: Bounds, gap: number): Point {
  let current = clampPoint(point, bounds)
  // Moving out of one box can land in another: a few passes settle it (there are only two boxes in practice).
  for (let pass = 0; pass <= boxes.length; pass++) {
    const hit = boxes.find((box) => overlaps(current, tile, box, gap))
    if (!hit) return current
    const options: Point[] = [
      { x: current.x, y: hit.y + hit.h + gap },
      { x: current.x, y: hit.y - gap - tile.h },
      { x: hit.x + hit.w + gap, y: current.y },
      { x: hit.x - gap - tile.w, y: current.y },
    ].filter((option) => option.x >= bounds.minX && option.x <= bounds.maxX && option.y >= bounds.minY && option.y <= bounds.maxY)
    const best = options
      .filter((option) => !boxes.some((box) => overlaps(option, tile, box, gap)))
      .sort((a, b) => travel(current, a) - travel(current, b))[0]
    if (!best) return current
    current = best
  }
  return current
}

/**
 * Moves the tile out of the boxes (the dock, the 「말 걸기」 control) by the shortest way that stays inside the bounds:
 * under, over, right or left of the box. With no way out (a very small stage) the clamped place stays. A tile that only
 * breaks the clear space by a few px (a corner next to the dock) is nudged sideways to a thin gap rather than thrown
 * clear over the dock.
 */
export function avoidBoxes(point: Point, tile: Size, boxes: readonly Box[], bounds: Bounds, gap = SELF_TILE_GAP): Point {
  const roomy = resolveBoxes(point, tile, boxes, bounds, gap)
  const tight = resolveBoxes(point, tile, boxes, bounds, SELF_TILE_MIN_GAP)
  const clamped = clampPoint(point, bounds)
  const tightClear = !boxes.some((box) => overlaps(tight, tile, box, SELF_TILE_MIN_GAP))
  return tightClear && travel(clamped, roomy) > travel(clamped, tight) + 24 ? tight : roomy
}

/** One keyboard step (arrow key), kept inside the bounds. */
export function nudgePoint(point: Point, dx: number, dy: number, bounds: Bounds): Point {
  return clampPoint({ x: point.x + dx, y: point.y + dy }, bounds)
}

/** Saved values from other builds or by hand: only two finite numbers are taken, held to 0…1. */
export function parseSelfTileRatio(value: unknown): Ratio | null {
  if (typeof value !== 'object' || value === null) return null
  const { fx, fy } = value as Record<string, unknown>
  if (typeof fx !== 'number' || typeof fy !== 'number' || !Number.isFinite(fx) || !Number.isFinite(fy)) return null
  return { fx: clamp(fx, 0, 1), fy: clamp(fy, 0, 1) }
}

type ReadStorage = Pick<Storage, 'getItem'>
type WriteStorage = Pick<Storage, 'setItem' | 'removeItem'>

const browserStorage = () => {
  try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null }
}

/** `null` = never moved (the default corner). Storage that is missing, blocked or holds junk reads as never moved. */
export function loadSelfTileRatio(storage: ReadStorage | null = browserStorage()): Ratio | null {
  try {
    const raw = storage?.getItem(SELF_TILE_KEY)
    return raw ? parseSelfTileRatio(JSON.parse(raw)) : null
  } catch {
    return null
  }
}

/** `null` forgets the place. A full or blocked storage just means it is not remembered. */
export function saveSelfTileRatio(ratio: Ratio | null, storage: WriteStorage | null = browserStorage()) {
  try {
    if (!storage) return
    if (!ratio) storage.removeItem(SELF_TILE_KEY)
    else storage.setItem(SELF_TILE_KEY, JSON.stringify({ fx: Math.round(ratio.fx * 10000) / 10000, fy: Math.round(ratio.fy * 10000) / 10000 }))
  } catch { /* Not remembered. */ }
}
