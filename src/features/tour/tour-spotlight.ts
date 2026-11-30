import { spring } from 'motion'
import { spotSpring } from './tour-motion.ts'
import { appZoom } from '../../shared/lib/app-zoom.ts'

/**
 * The tour's dim with its lit hole (user decision 2026-11-26: the old hole animated top/left/width/height with a
 * full-screen `box-shadow` and a glow, repainting the whole screen every frame; 2026-11-30: the rest of the screen is
 * blurred and only a little darkened, so its context stays readable).
 *
 * A move (user decision 2026-11-26, 「좀 더 자연스럽게」): the hole rides a spring (motion's `spring`, tour-motion.ts) that
 * chases the move's own progress — the target box slides from where the hole is to where it goes on a minimum-jerk
 * profile, and each edge follows it on the spring, so the light trails a little and settles onto the target without a
 * bounce. A scroll mid-move moves the target (the spring keeps its velocity).
 *
 * Pieces (tour-layer.css), on whole pixels (fractional edges would show seams between them):
 * - four shades around the hole, each with the blur (`backdrop-filter`) — only the area outside the hole is blurred,
 *   never one full-screen layer under a mask: top and bottom are full-screen sheets moved up/down (translate), left and
 *   right are strips moved there and as tall as the hole (their `height`; a scale would stretch the blur too).
 * - four 18px corner caps (the hole's rounded corners), moved only; masked to the corner, blurred the same.
 * - the lit ring (the violet edge and glow): painted once at the hole's size; hidden while the hole moves and shown
 *   again where it lands (opacity only), so the glow is never repainted per frame.
 *
 * Pure geometry (`spotlightTransforms`) is separate from the DOM so Node tests can check it.
 */

export type SpotRect = { left: number; top: number; width: number; height: number }
/** A move: its length (ms) and its progress over time (`t` 0–1 → 0–1), which the spring chases. */
export type SpotMotion = { duration: number; ease: (t: number) => number }

/** A hole between two holes, on whole pixels (fractional edges would show seams between the pieces). */
export function spotBetween(from: SpotRect, to: SpotRect, progress: number): SpotRect {
  return roundSpot(mixSpot(from, to, progress))
}

const mixSpot = (from: SpotRect, to: SpotRect, progress: number): SpotRect => {
  const mix = (a: number, b: number) => a + (b - a) * progress
  return { left: mix(from.left, to.left), top: mix(from.top, to.top), width: mix(from.width, to.width), height: mix(from.height, to.height) }
}
const roundSpot = (spot: SpotRect): SpotRect => ({ left: Math.round(spot.left), top: Math.round(spot.top), width: Math.round(spot.width), height: Math.round(spot.height) })

const EDGES = ['left', 'top', 'width', 'height'] as const
type Edge = (typeof EDGES)[number]
type SpringGenerator = ReturnType<typeof spring>

/**
 * The hole's four numbers on motion's spring, each chasing a target that moves (retargeted every frame from where it
 * is and how fast it goes). Pure: Node tests drive it with their own clock.
 */
export class SpotSpring {
  private value: SpotRect
  private readonly velocity: Record<Edge, number> = { left: 0, top: 0, width: 0, height: 0 }
  private generators: Record<Edge, SpringGenerator> | null = null

  constructor(start: SpotRect) {
    this.value = { ...start }
  }

  get now(): SpotRect { return { ...this.value } }

  /** A new move of `moveMs`: the spring's stiffness follows the move's length (velocity is kept). */
  tune(moveMs: number) {
    const options = spotSpring(moveMs)
    const make = (edge: Edge) => spring({ keyframes: [this.value[edge], this.value[edge]], velocity: this.velocity[edge], ...options })
    this.generators = { left: make('left'), top: make('top'), width: make('width'), height: make('height') }
  }

  /** Advances `dt` ms toward `target`; true when every edge is at rest on it. */
  step(target: SpotRect, dt: number): boolean {
    if (!this.generators) this.tune(0)
    let rest = true
    for (const edge of EDGES) {
      const generator = this.generators![edge]
      generator.retarget?.([this.value[edge], target[edge]], this.velocity[edge])
      const state = generator.next(dt)
      this.value[edge] = state.value
      this.velocity[edge] = state.done ? 0 : (generator.velocity?.(dt) ?? 0)
      if (!state.done) rest = false
    }
    return rest
  }

  /** Placed at once (no motion). */
  jump(spot: SpotRect) {
    this.value = { ...spot }
    for (const edge of EDGES) this.velocity[edge] = 0
  }
}

/** The hole's corner radius (tour-layer.css corner caps). */
export const SPOT_RADIUS = 18

/** No hole: an empty one in the middle of the screen (the shades meet and cover it all). */
export const closedSpot = (width: number, height: number): SpotRect => ({ left: Math.round(width / 2), top: Math.round(height / 2), width: 0, height: 0 })

/** How far inside the screen's sides the lit edge stays (its 2px violet ring included). */
export const SPOT_EDGE = 6

/**
 * The lit area kept inside the screen's left and right sides, so its violet edge shows all round: a target wider than the
 * screen (the home hero's attendance path runs past the right edge at 1280 / 1440, UX review 9-1) is lit up to
 * `SPOT_EDGE` from the side instead of being cut there. Top and bottom are left alone (a scroll brings them in).
 */
export function insideScreen(spot: SpotRect, width: number): SpotRect {
  const left = Math.max(spot.left, SPOT_EDGE)
  const right = Math.min(spot.left + spot.width, width - SPOT_EDGE)
  if (right <= left) return spot
  return { ...spot, left, width: right - left }
}

export type SpotTransforms = {
  top: string
  bottom: string
  left: string
  right: string
  tl: string
  tr: string
  bl: string
  br: string
  /** The left and right strips' height (the hole's, in px). */
  strip: number
  /** The corner caps fit inside the hole (it is at least two radii wide and tall). */
  corners: boolean
}

/** Transforms of every piece for a hole on a `width` × `height` screen. */
export function spotlightTransforms(spot: SpotRect, width: number, height: number): SpotTransforms {
  const { left, top } = spot
  const right = left + spot.width
  const bottom = top + spot.height
  const at = (x: number, y: number) => `translate3d(${x}px, ${y}px, 0)`
  return {
    top: at(0, top - height),
    bottom: at(0, bottom),
    left: at(left - width, top),
    right: at(right, top),
    strip: Math.max(0, spot.height),
    tl: at(left, top),
    tr: at(right - SPOT_RADIUS, top),
    bl: at(left, bottom - SPOT_RADIUS),
    br: at(right - SPOT_RADIUS, bottom - SPOT_RADIUS),
    corners: spot.width >= SPOT_RADIUS * 2 && spot.height >= SPOT_RADIUS * 2,
  }
}

/** A screen spot in CSS px. */
const cssSpot = (spot: SpotRect, zoom: number): SpotRect =>
  zoom === 1 ? spot : { left: spot.left / zoom, top: spot.top / zoom, width: spot.width / zoom, height: spot.height / zoom }

const PIECES = ['top', 'bottom', 'left', 'right', 'tl', 'tr', 'bl', 'br'] as const
type Piece = (typeof PIECES)[number]

/** Drives the pieces inside `root` (`.service-tour-dim`) and the ring (`.service-tour-spot`). */
export class Spotlight {
  private readonly root: HTMLElement
  private readonly ring: HTMLElement
  private readonly pieces: Record<Piece, HTMLElement>
  private current: SpotRect | null = null
  /** The hole on its spring (fractional; drawn on whole pixels). */
  private readonly spring: SpotSpring
  /** The move under way: from where the hole was to `to`; `actual` is where the lit elements are now (a scroll). */
  private move: { from: SpotRect; to: SpotRect; actual: SpotRect | null; motion: SpotMotion; start: number; last: number } | null = null
  private frame = 0
  private ringTimer = 0
  private ringSize = ''
  /**
   * Where the pieces' own origin sits on screen. Inside the account modal the layer's fixed box can start off the
   * viewport's corner: holes (in viewport coordinates) are shifted by it. Measured once per placement, not per frame.
   */
  private origin = { x: 0, y: 0 }

  constructor(root: HTMLElement, ring: HTMLElement, start: SpotRect | null = null) {
    this.root = root
    this.ring = ring
    const piece = (selector: string) => root.querySelector<HTMLElement>(selector)!
    this.pieces = {
      top: piece('[data-side="top"]'), bottom: piece('[data-side="bottom"]'), left: piece('[data-side="left"]'), right: piece('[data-side="right"]'),
      tl: piece('[data-corner="tl"]'), tr: piece('[data-corner="tr"]'), bl: piece('[data-corner="bl"]'), br: piece('[data-corner="br"]'),
    }
    // `start`: where the last mount's hole was (the account modal moves the tour layer), so it carries on from there.
    const first = start ?? closedSpot(innerWidth, innerHeight)
    this.spring = new SpotSpring(first)
    this.draw(first)
  }

  /** The hole now (null: none). */
  get spot() { return this.current }
  /** Where the hole is drawn now (mid-move too). */
  get drawn(): SpotRect { return roundSpot(this.spring.now) }
  get moving() { return this.move !== null }

  /**
   * Lights `spot` (null: no hole). With `motion` the hole moves there on its spring; without, it is placed at once (a
   * scroll or a resize at rest, reduced motion). `from`: the hole starts there (a new step's area opening onto its
   * targets). The ring (`ring`): `after` the move (hidden meanwhile; the default), shown at its end place `now`, or
   * `glide` there with the hole (a short settle, so the ring never blinks).
   */
  place(spot: SpotRect | null, motion: SpotMotion | null = null, { from = null, ring = 'after' }: { from?: SpotRect | null; ring?: 'after' | 'now' | 'glide' } = {}) {
    const box = this.root.getBoundingClientRect()
    this.origin = { x: Math.round(box.left), y: Math.round(box.top) }
    const target = spot ?? closedSpot(innerWidth, innerHeight)
    this.current = spot
    this.ring.toggleAttribute('data-glide', Boolean(motion) && ring === 'glide' && this.ring.hasAttribute('data-spot'))
    if (motion && ring !== 'after') { window.clearTimeout(this.ringTimer); this.showRing() }
    else this.placeRing(motion)
    if (from && motion) {
      this.spring.jump(from)
      this.draw(roundSpot(from))
    }
    if (!motion || typeof requestAnimationFrame !== 'function') {
      cancelAnimationFrame(this.frame)
      this.frame = 0
      this.move = null
      this.spring.jump(target)
      this.draw(target)
      return
    }
    this.spring.tune(motion.duration)
    this.move = { from: this.spring.now, to: target, actual: null, motion, start: -1, last: -1 }
    if (!this.frame) this.frame = requestAnimationFrame(this.step)
  }

  /**
   * Where the lit elements are now (re-measured on a scroll or a resize). At rest the hole moves there at once; mid-move
   * the end of the move bends onto it, and the spring settles on it.
   */
  follow(spot: SpotRect | null) {
    if (!this.move) { this.place(spot); return }
    this.current = spot
    this.move.actual = spot ?? closedSpot(innerWidth, innerHeight)
    // The edge, once shown (the move has ended), stays on the target.
    if (this.ring.hasAttribute('data-spot')) this.showRing()
  }

  /** Re-applies the hole for a new screen size (the shades are sized in viewport units). */
  resize() {
    if (!this.moving) this.draw(this.current ?? closedSpot(innerWidth, innerHeight))
  }

  dispose() {
    cancelAnimationFrame(this.frame)
    this.frame = 0
    this.move = null
    window.clearTimeout(this.ringTimer)
  }

  private readonly step = (time: number) => {
    const move = this.move
    if (!move) { this.frame = 0; return }
    if (move.start < 0) { move.start = time; move.last = time }
    const dt = Math.min(50, time - move.last)
    move.last = time
    const progress = move.motion.duration > 0 ? Math.min(1, (time - move.start) / move.motion.duration) : 1
    let target = mixSpot(move.from, move.to, move.motion.ease(progress))
    if (move.actual) {
      // A cubic weight: the end of the move bends onto where the target is now.
      const weight = progress * progress * progress
      const actual = move.actual
      const shift = (edge: Edge) => target[edge] + (actual[edge] - move.to[edge]) * weight
      target = { left: shift('left'), top: shift('top'), width: shift('width'), height: shift('height') }
    }
    const rest = this.spring.step(target, dt)
    this.draw(roundSpot(this.spring.now))
    if (progress >= 1 && rest) {
      this.move = null
      this.frame = 0
      return
    }
    this.frame = requestAnimationFrame(this.step)
  }

  private draw(spot: SpotRect) {
    // Spots are on screen; the pieces' transforms are CSS px (÷ the wide-window zoom, src/shared/lib/app-zoom.ts).
    const zoom = appZoom()
    const { x, y } = this.origin
    const next = spotlightTransforms(cssSpot({ ...spot, left: spot.left - x, top: spot.top - y }, zoom), innerWidth / zoom, innerHeight / zoom)
    this.root.toggleAttribute('data-corners', next.corners)
    // No hole: one sheet blurs the whole screen (two sheets meeting would show a seam in the blur).
    this.root.toggleAttribute('data-closed', spot.width <= 0 || spot.height <= 0)
    for (const name of PIECES) this.pieces[name].style.transform = next[name]
    const strip = `${next.strip}px`
    if (this.pieces.left.style.height !== strip) {
      this.pieces.left.style.height = strip
      this.pieces.right.style.height = strip
    }
  }

  /** The violet edge: shown at once without motion; mid-move it fades out and comes back where the move ends. */
  private placeRing(motion: SpotMotion | null) {
    window.clearTimeout(this.ringTimer)
    if (!motion) { this.showRing(); return }
    this.ring.removeAttribute('data-spot')
    this.ringTimer = window.setTimeout(() => this.showRing(), motion.duration)
  }

  private showRing() {
    const spot = this.current
    if (!spot) { this.ring.removeAttribute('data-spot'); return }
    const zoom = appZoom()
    const css = cssSpot({ ...spot, left: spot.left - this.origin.x, top: spot.top - this.origin.y }, zoom)
    const size = `${Math.round(spot.width)}x${Math.round(spot.height)}@${zoom}`
    // A new size repaints the ring once; a new place only moves it.
    if (size !== this.ringSize) {
      this.ring.style.width = `${css.width}px`
      this.ring.style.height = `${css.height}px`
      this.ringSize = size
    }
    this.ring.style.transform = `translate3d(${css.left}px, ${css.top}px, 0)`
    this.ring.setAttribute('data-spot', 'true')
  }
}
