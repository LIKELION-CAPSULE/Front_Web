/*
 * Where the call screen's 「나」 tile sits when the user moved it (user decision 2026-12-01): anywhere on the stage,
 * never over the dock or the 친밀도 card, never outside the stage. Pure geometry + this browser's memory of the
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
/** Clear space kept around the dock and the 친밀도 card. */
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
 * Moves the tile out of the boxes (the dock, the 친밀도 card) by the shortest way that stays inside the bounds:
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

export type StepOutcome = 'moved' | 'jumped' | 'edge' | 'blocked'

/**
 * One keyboard step. A step that would land on the dock or the 친밀도 card does not bounce back (the resting rule of
 * `avoidBoxes` would push it to where it came from): the tile steps over the box to its far side, in the direction of
 * travel, when there is room inside the bounds there (`jumped`). With no room (the box reaches the stage edge, or
 * another box is behind it) it stays and says so (`blocked`); at the stage edge it stays (`edge`). A tile resting
 * beside a box (down to the thin gap) can still slide along it. Real overlap is judged with the thin gap; the far
 * side is reached with the full gap.
 */
export function stepTile(point: Point, dx: number, dy: number, tile: Size, boxes: readonly Box[], bounds: Bounds, gap = SELF_TILE_GAP): { point: Point; outcome: StepOutcome } {
  const from = clampPoint(point, bounds)
  let next = nudgePoint(from, dx, dy, bounds)
  if (next.x === from.x && next.y === from.y) return { point: from, outcome: 'edge' }
  let jumped = false
  for (let pass = 0; pass <= boxes.length; pass++) {
    const hit = boxes.find((box) => overlaps(next, tile, box, SELF_TILE_MIN_GAP))
    if (!hit) return { point: next, outcome: jumped ? 'jumped' : 'moved' }
    const over: Point = {
      x: dx > 0 ? hit.x + hit.w + gap : dx < 0 ? hit.x - gap - tile.w : next.x,
      y: dy > 0 ? hit.y + hit.h + gap : dy < 0 ? hit.y - gap - tile.h : next.y,
    }
    if (over.x < bounds.minX || over.x > bounds.maxX || over.y < bounds.minY || over.y > bounds.maxY) return { point: from, outcome: 'blocked' }
    next = over
    jumped = true
  }
  return { point: from, outcome: 'blocked' }
}

/** Where the tile is, in words for a screen reader: 「왼쪽 위」「오른쪽 아래」「가운데」, 「끝」 when it touches that stage edge. */
export function selfTilePlaceLabel(point: Point, bounds: Bounds): string {
  const spanX = bounds.maxX - bounds.minX
  const spanY = bounds.maxY - bounds.minY
  const fx = spanX > 0 ? (point.x - bounds.minX) / spanX : 1
  const fy = spanY > 0 ? (point.y - bounds.minY) / spanY : 0
  const side = fx < 0.34 ? '왼쪽' : fx > 0.66 ? '오른쪽' : ''
  const level = fy < 0.34 ? '위' : fy > 0.66 ? '아래' : ''
  const place = side && level ? `${side} ${level}` : side || level || '가운데'
  const edges = [
    spanX > 0 && point.x <= bounds.minX + 0.5 ? '왼쪽' : spanX > 0 && point.x >= bounds.maxX - 0.5 ? '오른쪽' : '',
    spanY > 0 && point.y <= bounds.minY + 0.5 ? '위' : spanY > 0 && point.y >= bounds.maxY - 0.5 ? '아래' : '',
  ].filter(Boolean)
  return edges.length ? `${place}, ${edges.join('·')} 가장자리` : place
}

/** The sentence announced after a key (aria-live): the new place, or why it did not move. */
export function selfTileAnnouncement(outcome: StepOutcome | 'home', place: string): string {
  switch (outcome) {
    case 'moved': return `나 화면: ${place}`
    case 'jumped': return `카드를 건너 옮겼어요. 나 화면: ${place}`
    case 'edge': return `더 갈 수 없어요. 나 화면: ${place}`
    case 'blocked': return `카드나 독에 막혀 더 갈 수 없어요. 나 화면: ${place}`
    case 'home': return `기본 위치로 돌아왔어요. 나 화면: ${place}`
  }
}

/** Writes a sentence into the live region; the same sentence twice still reads out (a trailing no-break space changes the text). */
export function setLiveText(live: { textContent: string | null }, text: string) {
  live.textContent = live.textContent === text ? `${text}\u00a0` : text
}

/**
 * A pointer move that arrives with no button pressed (mouse / pen) means the press ended somewhere the tile did not
 * hear about (released outside the window, over another element): the drag state is stale and must end.
 */
export function pressEnded(event: { pointerType: string; buttons: number }): boolean {
  return event.pointerType !== 'touch' && event.buttons === 0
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

/*
 * The tile's SIZE (user feedback 2026-12-01: half the window with the chat open left it too small). One number, the
 * scale of the stylesheet's default size (1 = the default), so the tile keeps its proportions and a stage that changes
 * size still gives the size it gave before (the default itself follows the stage). The place stays a ratio (above).
 */

/** The size is remembered apart from the place (a never-resized tile has no entry: the default). */
export const SELF_TILE_SCALE_KEY = 'capsule-self-tile-scale:v1'
/** Never narrower than this (CSS px): a face still reads, and the title bar's words still fit. */
export const SELF_TILE_MIN_WIDTH = 112
/** Never wider than this, nor than this share of the stage's free width / height. */
export const SELF_TILE_MAX_WIDTH = 480
export const SELF_TILE_MAX_SHARE = 0.55
/** One +/− key step, and with Shift. */
export const SELF_TILE_SCALE_STEP = 0.1
export const SELF_TILE_SCALE_STEP_BIG = 0.25

export type ScaleLimits = { min: number; max: number }
export type ResizeEdge = 'left' | 'right'

/** The scales the stage allows; the default (1) is always inside them (a stage too small for more keeps the default). */
export function scaleLimits(base: Size, stage: Size, margin = SELF_TILE_MARGIN): ScaleLimits {
  const freeW = Math.max(0, stage.w - margin * 2)
  const freeH = Math.max(0, stage.h - margin * 2)
  const min = Math.min(1, SELF_TILE_MIN_WIDTH / base.w)
  const max = Math.min(SELF_TILE_MAX_WIDTH / base.w, (freeW * SELF_TILE_MAX_SHARE) / base.w, (freeH * SELF_TILE_MAX_SHARE) / base.h)
  return { min, max: Math.max(1, max) }
}

export const clampScale = (scale: number, limits: ScaleLimits) => clamp(scale, limits.min, limits.max)

/** Rounded so a remembered or announced scale is not 1.2000000000000002. */
export const roundScale = (scale: number) => Math.round(scale * 1000) / 1000

/**
 * The scale a corner drag asks for: the pointer's travel (CSS px) from the press, the width and the height each give a
 * scale and the two are averaged (so a drag along the diagonal follows the pointer and the proportions never change).
 * The left corner grows the tile to the left (dx negative = bigger); both corners grow it down.
 */
export function dragScale({ edge, dx, dy, start, base }: { edge: ResizeEdge; dx: number; dy: number; start: Size; base: Size }): number {
  const byWidth = (start.w + (edge === 'right' ? dx : -dx)) / base.w
  const byHeight = (start.h + dy) / base.h
  return (byWidth + byHeight) / 2
}

/**
 * The most a drag from `edge` may grow to: the corner opposite the handle stays where it is, so the tile can grow only as
 * far as the stage's margin on the handle's side and at the bottom.
 */
export function anchoredMaxScale({ edge, origin, start, base, stage, margin = SELF_TILE_MARGIN }: { edge: ResizeEdge; origin: Point; start: Size; base: Size; stage: Size; margin?: number }): number {
  const room = edge === 'right' ? stage.w - margin - origin.x : origin.x + start.w - margin
  return Math.min(room / base.w, (stage.h - margin - origin.y) / base.h)
}

/** The top-left after a resize: the side opposite the handle keeps its place (the right edge, when the left corner was dragged). */
export function resizedOrigin(origin: Point, start: Size, next: Size, edge: ResizeEdge): Point {
  return { x: edge === 'right' ? origin.x : origin.x + start.w - next.w, y: origin.y }
}

/** One +/− key: `direction` 1 bigger, −1 smaller; the result is held inside the limits. */
export function stepScale(scale: number, direction: 1 | -1, big: boolean, limits: ScaleLimits): number {
  return clampScale(roundScale(scale + direction * (big ? SELF_TILE_SCALE_STEP_BIG : SELF_TILE_SCALE_STEP)), limits)
}

export type ScaleOutcome = 'resized' | 'largest' | 'smallest' | 'default'

/** The sentence announced after a size key (aria-live). */
export function selfTileScaleAnnouncement(outcome: ScaleOutcome, scale: number): string {
  const percent = `${Math.round(scale * 100)}%`
  switch (outcome) {
    case 'resized': return `나 화면 크기: ${percent}`
    case 'largest': return `더 키울 수 없어요. 나 화면 크기: ${percent}`
    case 'smallest': return `더 줄일 수 없어요. 나 화면 크기: ${percent}`
    case 'default': return `기본 크기로 돌아왔어요. 나 화면 크기: ${percent}`
  }
}

/** Saved values from other builds or by hand: one finite positive number; limits are applied when it is used. */
export function parseSelfTileScale(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 10 ? value : null
}

/** `null` = never resized (the default size). */
export function loadSelfTileScale(storage: ReadStorage | null = browserStorage()): number | null {
  try {
    const raw = storage?.getItem(SELF_TILE_SCALE_KEY)
    return raw ? parseSelfTileScale(JSON.parse(raw)) : null
  } catch {
    return null
  }
}

/** `null` (or the default, 1) forgets the size. A full or blocked storage just means it is not remembered. */
export function saveSelfTileScale(scale: number | null, storage: WriteStorage | null = browserStorage()) {
  try {
    if (!storage) return
    if (scale === null || Math.abs(scale - 1) < 0.001) storage.removeItem(SELF_TILE_SCALE_KEY)
    else storage.setItem(SELF_TILE_SCALE_KEY, JSON.stringify(roundScale(scale)))
  } catch { /* Not remembered. */ }
}
