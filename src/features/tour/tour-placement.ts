/**
 * Where the tour's mascot and its bubble go (service tour, user decision 2026-11-30): into an empty part of the screen
 * beside the lit area, never over it, never over what the step must keep clear (the practice call's dock, chat and the
 * mate's face), and on screen. Dependency-free: the controller measures the screen and asks here.
 *
 * The guide is the bubble and the mascot side by side (`row`, the mascot on the outer side, so it faces the bubble and
 * the lit area at once) or the bubble over the mascot (`stack`, narrower, for tight places). The mascot is large
 * (280–320px where there is room) and shrinks step by step (to ~180px) where the room is tight (user decision
 * 2026-11-30). Candidates sit right of, left of, below and above the lit area (aligned to its middle and to either end)
 * and in the screen's corners, at each mascot size; each costs what it covers of the lit area and the kept-clear parts,
 * plus a little for how far it is from the lit area and for every px the mascot shrinks; the cheapest wins, the first
 * of equals (the preferred place) on a tie.
 */

export type Box = { left: number; top: number; right: number; bottom: number }
export type Size = { width: number; height: number }
/** A kept-clear box; `weight` makes covering it cost that many times more (the mate's face: the one thing a press must reach). */
export type AvoidBox = Box & { weight?: number }

export type GuideLayout = 'row' | 'stack'
/** The guide's top-left corner (screen px), its layout, the side its mascot sits on and the mascot's size. */
export type GuidePlace = { left: number; top: number; layout: GuideLayout; mascot: 'left' | 'right'; size: Size }

export type GuideParts = {
  bubble: Size
  mascot: Size
  /** Between the bubble and the mascot. */
  gap: number
}

/** What the controller measures: the bubble, the gap, and the mascot's sizes, largest (preferred) first. */
export type GuideInput = {
  bubble: Size
  gap: number
  mascots: readonly Size[]
}

export type GuideRoom = {
  viewport: Size
  /** Kept clear besides the lit area. */
  avoid: readonly AvoidBox[]
  /** How far from the screen's sides the guide stays. */
  margin?: number
  /** The guide's top never goes above this (the app header). */
  top?: number
  /** Between the lit area and the guide. */
  gap?: number
}

/** Covering the lit area or a kept-clear part costs this much per px². */
const COVER_WEIGHT = 8
/** Each px of distance between the guide and the lit area. */
const DISTANCE_WEIGHT = 40
/**
 * Each px² of the guide that is off screen: worse than covering something (a cut-off bubble hides its buttons), so on a
 * narrow window where the row does not fit at all, the stack — or a corner — is used instead.
 */
const OFFSCREEN_WEIGHT = 40
/** The narrower stack is used only where the row does not fit as well. */
const STACK_COST = 4000
/** Each px the mascot is shorter than its largest size. */
const SHRINK_WEIGHT = 120

export function overlap(a: Box, b: Box): number {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left)
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
  return width > 0 && height > 0 ? width * height : 0
}

/** The guide's size in a layout. */
export function guideSize(layout: GuideLayout, parts: GuideParts): Size {
  const { bubble, mascot, gap } = parts
  return layout === 'row'
    ? { width: bubble.width + gap + mascot.width, height: Math.max(bubble.height, mascot.height) }
    : { width: Math.max(bubble.width, mascot.width), height: bubble.height + gap + mascot.height }
}

/** Shortest distance between two boxes (0 when they touch or overlap). */
function distance(a: Box, b: Box): number {
  const dx = Math.max(0, a.left - b.right, b.left - a.right)
  const dy = Math.max(0, a.top - b.bottom, b.top - a.bottom)
  return Math.hypot(dx, dy)
}

const boxAt = (left: number, top: number, size: Size): Box => ({ left, top, right: left + size.width, bottom: top + size.height })

const partsOf = (input: GuideInput, mascot: Size): GuideParts => ({ bubble: input.bubble, mascot, gap: input.gap })

/** What a place costs (see the file comment). */
export function guideCost(place: GuidePlace, input: GuideInput, spot: Box, room: GuideRoom): number {
  const parts = partsOf(input, place.size)
  const size = guideSize(place.layout, parts)
  const box = boxAt(place.left, place.top, size)
  const pad = 8
  let total = overlap(box, { left: spot.left - pad, top: spot.top - pad, right: spot.right + pad, bottom: spot.bottom + pad }) * COVER_WEIGHT
  for (const part of room.avoid) total += overlap(box, part) * COVER_WEIGHT * (part.weight ?? 1)
  const margin = room.margin ?? 16
  const inside = overlap(box, { left: 0, top: 0, right: room.viewport.width, bottom: room.viewport.height })
  total += (size.width * size.height - inside) * OFFSCREEN_WEIGHT
  total += distance(box, spot) * DISTANCE_WEIGHT
  if (place.layout === 'stack') total += STACK_COST
  total += Math.max(0, (input.mascots[0]?.height ?? 0) - place.size.height) * SHRINK_WEIGHT
  // Hugging the screen's edge reads as stuck there: a small cost under the margin.
  if (box.left < margin || box.right > room.viewport.width - margin) total += 1
  return total
}

/** Every place tried for a lit `spot`, preferred first: each layout at each mascot size. */
export function guideCandidates(spot: Box, input: GuideInput, room: GuideRoom): GuidePlace[] {
  return input.mascots.flatMap((mascot) => placesFor(spot, partsOf(input, mascot), room))
}

function placesFor(spot: Box, parts: GuideParts, room: GuideRoom): GuidePlace[] {
  const margin = room.margin ?? 16
  const gap = room.gap ?? 20
  const minTop = Math.max(margin, room.top ?? margin)
  const { width: vw, height: vh } = room.viewport
  const places: GuidePlace[] = []
  for (const layout of ['row', 'stack'] as const) {
    const size = guideSize(layout, parts)
    const clampX = (x: number) => Math.round(Math.max(margin, Math.min(x, vw - margin - size.width)))
    const clampY = (y: number) => Math.round(Math.max(minTop, Math.min(y, vh - margin - size.height)))
    const middleY = (spot.top + spot.bottom) / 2 - size.height / 2
    const middleX = (spot.left + spot.right) / 2 - size.width / 2
    const ys = [middleY, spot.top, spot.bottom - size.height]
    const xs = [middleX, spot.left, spot.right - size.width]
    const add = (x: number, y: number, mascot: 'left' | 'right') => places.push({ left: clampX(x), top: clampY(y), layout, mascot, size: parts.mascot })
    // Beside: the bubble toward the lit area, the mascot on the outer side.
    for (const y of ys) add(spot.right + gap, y, 'right')
    for (const y of ys) add(spot.left - gap - size.width, y, 'left')
    // Below and above: the mascot on the side away from the lit area's middle.
    for (const y of [spot.bottom + gap, spot.top - gap - size.height]) {
      for (const x of xs) {
        const centre = x + size.width / 2
        const spotCentre = (spot.left + spot.right) / 2
        add(x, y, centre < spotCentre ? 'left' : 'right')
        add(x, y, centre < spotCentre ? 'right' : 'left')
      }
    }
    // The screen's corners (a lit area too large to leave room beside it).
    for (const [x, y, mascot] of [[margin, vh, 'left'], [vw, vh, 'right'], [margin, minTop, 'left'], [vw, minTop, 'right']] as const) add(x, y, mascot)
  }
  return places
}

/** The cheapest place for the guide beside a lit `spot` (see the file comment). */
export function chooseGuidePlace(spot: Box, input: GuideInput, room: GuideRoom): GuidePlace {
  const candidates = guideCandidates(spot, input, room)
  let best = candidates[0]!
  let bestCost = guideCost(best, input, spot, room)
  for (const candidate of candidates.slice(1)) {
    const value = guideCost(candidate, input, spot, room)
    if (value < bestCost - 0.5) {
      best = candidate
      bestCost = value
    }
  }
  return best
}
