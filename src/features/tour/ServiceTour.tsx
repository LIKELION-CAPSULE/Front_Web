import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { appZoom } from '@/shared/lib/app-zoom'
import { useBackend } from '@/features/backend/backend-context'
import { useDemo } from '@/features/demo/demo-context'
import { availableMates } from '@/features/mates/catalog'
import { resolveMateFeatures } from '@/features/mates/mate-features'
import { Button } from '@/shared/ui/Button'
import { useReducedMotion } from '@/shared/lib/use-reduced-motion'
import { SCREEN_LABELS, tourHref, tourSteps, type TourAvoid, type TourStep } from './tour-steps'
import { focusTourTrigger, markTourSeen, takeTourNext, takeTourOrigin } from './tour-start'
import { chooseGuidePlace, type Box, type Size } from './tour-placement'
import { Spotlight, insideScreen, type SpotRect } from './tour-spotlight'
import { moveDuration, reachProgress } from './tour-motion'
import { mascotArt } from './tour-mascot'
import { TourGuide } from './TourGuide'
import './service-tour.css'

/**
 * The service tour controller (`?tour=<step>` on any screen; App mounts it); see tour-steps.ts for the script.
 *
 * User decision 2026-11-30: the 캡슐 마스코트 guides instead of 채린's cursor. A step lights its marks together (the rest
 * of the screen is blurred and a little darkened, tour-spotlight.ts) and the mascot, large, says the line in a dark
 * bubble beside it, in an empty part of the screen (tour-placement.ts) — on the practice call never over the dock, the
 * chat or the mate's face. Under the line: the progress dots and 「그만보기 · 이전 · 다음」. The last step is a card in the
 * middle with the mascot cheering and 「메이트 만나러 가기」.
 *
 * - Steps and screens change only when the user presses 「다음」/「이전」 (the controller navigates). Nothing on the real
 *   screen is pressed, typed into, played or opened.
 * - The lit area moves from step to step on a spring (minimum-jerk, 300–800 ms by distance); the guide glides to its
 *   new place. A target out of view scrolls in while the light already moves there (measured as it will be).
 * - The tour stays mounted from screen to screen (TourOverlay sits outside App's route Suspense): on a new screen the
 *   light holds still and the guide fades out until the screen's first mark shows up. Only a modal dialog opening moves
 *   the tour layer (a remount, TourLayer): the light carries on from where it was.
 * - The address keeps the step, so a reload resumes it. 「그만보기」 (or Esc) returns to the screen the tour started from.
 * - After arriving, the controller waits for the step's first mark (a MutationObserver, up to `waitMs`); one that does
 *   not show up in time is skipped in the direction of travel.
 * - Nothing is measured per frame: the light is placed when a step is ready, and again only on a scroll, a resize or a
 *   size change of what it lights.
 * - The lock (inert app, no scrolling, the top-layer sheet and its move into the account modal) belongs to TourLayer,
 *   which holds it from the first frame, before this chunk has loaded; this renders inside it.
 * - Without a mate (none came back from the server) there is nothing to show: the tour says so and closes.
 * - Reduced motion: no blur (a darker dim instead), no glide, the mascot holds still; the light is placed at once.
 */

const PAD = 8
const DEFAULT_WAIT_MS = 4000
/** The guide keeps below the app header and this far from the screen's sides and from the lit area (CSS px). */
const HEADER_PX = 72
const SIDE_PX = 16
const SPOT_GAP_PX = 20
/** The mascot (CSS px): 280–320 where there is room, shrinking where it is tight down to this (user decision 2026-11-30). */
const MASCOT_MAX_PX = 320
const MASCOT_MIN_PX = 180
/** The art's width to height (400×504). */
const MASCOT_ASPECT = 400 / 504

/** The mascot's sizes to try (screen px), largest first: 36% of the window's height within 280–320, down to 180. */
function mascotSizes(zoom: number): Size[] {
  const largest = Math.round(Math.min(MASCOT_MAX_PX, Math.max(280, (window.innerHeight / zoom) * 0.36)))
  const heights = [largest, largest * 0.86, largest * 0.74, 200, MASCOT_MIN_PX].map(Math.round).filter((height, at, all) => height <= largest && all.indexOf(height) === at)
  return heights.sort((a, b) => b - a).map((height) => ({ width: height * MASCOT_ASPECT * zoom, height: height * zoom }))
}
/** The light's last place when the tour unmounted (a modal dialog moves the layer), for the next mount. */
let carried: { spot: SpotRect; at: number } | null = null
const CARRY_OVER_MS = 4000

function findTarget(targets: readonly string[]): Element | null {
  for (const selector of targets) {
    const element = document.querySelector(selector)
    if (element && element.getClientRects().length) return element
  }
  return null
}

/** The box lighting `elements` (their joint box plus the padding), or null when none is drawn. */
function spotOf(elements: readonly Element[]): SpotRect | null {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  for (const element of elements) {
    const rect = element.getBoundingClientRect()
    if (!rect.width && !rect.height) continue
    left = Math.min(left, rect.left); top = Math.min(top, rect.top); right = Math.max(right, rect.right); bottom = Math.max(bottom, rect.bottom)
  }
  if (!Number.isFinite(left)) return null
  // Spots are on screen: the padding is PAD CSS px, × the wide-window zoom.
  const pad = PAD * appZoom()
  return insideScreen({ left: Math.round(left - pad), top: Math.round(top - pad), width: Math.round(right - left + pad * 2), height: Math.round(bottom - top + pad * 2) }, window.innerWidth)
}

const boxOf = (spot: SpotRect): Box => ({ left: spot.left, top: spot.top, right: spot.left + spot.width, bottom: spot.top + spot.height })

/** What the step keeps clear of the guide (screen px). */
function avoidBoxes(avoid: readonly TourAvoid[] | undefined): Box[] {
  const boxes: Box[] = []
  for (const { selector, area } of avoid ?? []) {
    const element = document.querySelector(selector)
    const rect = element?.getBoundingClientRect()
    if (!rect || !rect.width || !rect.height) continue
    const part = area ?? { left: 0, top: 0, right: 1, bottom: 1 }
    boxes.push({
      left: rect.left + rect.width * part.left,
      top: rect.top + rect.height * part.top,
      right: rect.left + rect.width * part.right,
      bottom: rect.top + rect.height * part.bottom,
    })
  }
  return boxes
}

/** Clear of the header and the screen's bottom edge. */
function inView(element: Element): boolean {
  const rect = element.getBoundingClientRect()
  const zoom = appZoom()
  return rect.top >= HEADER_PX * zoom && rect.bottom <= window.innerHeight - 24 * zoom
}

/** The boxes that scroll around `element` (and the page), with their offsets now. */
function scrollersOf(element: Element): { node: Element; left: number; top: number }[] {
  const nodes = new Set<Element>()
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth) nodes.add(node)
  }
  if (document.scrollingElement) nodes.add(document.scrollingElement)
  return [...nodes].map((node) => ({ node, left: node.scrollLeft, top: node.scrollTop }))
}

/**
 * Brings `element` into view without waiting: when it is out of view, `measure` runs on the page as it will be once
 * scrolled (scrolled there at once, measured, put back — nothing is painted in between), then the scroll starts (smooth,
 * or at once under reduced motion). In view already, `measure` runs on the page as it is.
 */
function scrollingInto<T>(element: Element, smooth: boolean, measure: () => T): T {
  if (inView(element)) return measure()
  const saved = scrollersOf(element)
  element.scrollIntoView({ block: 'center', behavior: 'instant' })
  const result = measure()
  if (!smooth) return result
  for (const { node, left, top } of saved) node.scrollTo({ left, top, behavior: 'instant' })
  element.scrollIntoView({ block: 'center', behavior: 'smooth' })
  return result
}

/** Finite animations running on the element or its ancestors (a dialog opening, a panel sliding in). */
function animationsAround(element: Element): Animation[] {
  const running: Animation[] = []
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (typeof node.getAnimations !== 'function') break
    for (const animation of node.getAnimations()) {
      const timing = animation.effect?.getComputedTiming()
      if (animation.playState === 'running' && timing && Number.isFinite(Number(timing.endTime))) running.push(animation)
    }
  }
  return running
}

/** How far the light travels between two holes (their middles, and how much their size changes). */
function travel(from: SpotRect, to: SpotRect): number {
  const dx = to.left + to.width / 2 - (from.left + from.width / 2)
  const dy = to.top + to.height / 2 - (from.top + from.height / 2)
  return Math.hypot(dx, dy) + (Math.abs(to.width - from.width) + Math.abs(to.height - from.height)) / 2
}

/** Is the app already showing the step's screen? */
function onScreen(step: TourStep, pathname: string, search: URLSearchParams, mateId: string): boolean {
  switch (step.screen) {
    case 'home':
    case 'outro':
      return pathname === '/' && !search.get('account')
    case 'call':
      return pathname === `/tour/call/${mateId}`
    case 'my-mates':
      return pathname === '/mates/me'
    case 'records':
      return pathname === '/records'
  }
}

export default function ServiceTour() {
  const location = useLocation()
  const navigate = useNavigate()
  const { home, status } = useBackend()
  const userId = useDemo().state.profile.userId
  const reduced = useReducedMotion()
  const search = useMemo(() => new URLSearchParams(location.search), [location.search])
  const mateId = availableMates(home)[0]?.id ?? ''
  const featureOverride = search.get('features')
  const context = useMemo(() => {
    const features = resolveMateFeatures(import.meta.env.DEV, featureOverride)
    return { mateId, features: { affinity: features.affinity, world: features.affinity && features.world } }
  }, [mateId, featureOverride])
  const steps = useMemo(() => tourSteps(context), [context])
  const stepId = search.get('tour')
  const found = steps.findIndex((value) => value.id === stepId)
  const index = Math.max(0, found)
  const step = steps[index]!
  // The direction of travel rides along in the history state (kept across a remount), and a missing target is
  // skipped the same way the user was going.
  const way: 1 | -1 = (location.state as { tourWay?: 1 | -1 } | null)?.tourWay === -1 ? -1 : 1
  const [target, setTarget] = useState<{ id: string; element: Element } | null>(null)
  const element = target?.id === step.id ? target.element : null
  const atScreen = mateId !== '' && onScreen(step, location.pathname, search, mateId)
  /** On its screen with its first mark found (a step without marks, the outro, is ready on arrival). */
  const ready = atScreen && (step.marks.length === 0 || target?.id === step.id)
  const next = steps[index + 1]
  const previous = steps[index - 1]
  const outro = step.screen === 'outro'

  const go = useCallback((to: TourStep, toWay: 1 | -1) => {
    if (!context.mateId) return
    navigate(tourHref(to, context), { replace: true, state: { tourWay: toWay } })
  }, [navigate, context])

  // Ending the tour either way (stopped or finished) marks it seen: it no longer starts by itself after a signup.
  const skip = useCallback(() => {
    markTourSeen(userId)
    navigate(takeTourOrigin(), { replace: true })
    focusTourTrigger()
  }, [navigate, userId])

  const meetMates = useCallback(() => {
    markTourSeen(userId)
    // A new account headed for a link someone sent (an invite, a mate's page) goes there; otherwise home's mate list.
    const next = takeTourNext()
    if (next) { navigate(next, { replace: true }); return }
    navigate('/', { replace: true })
    window.setTimeout(() => {
      const heading = document.getElementById('mates-heading')
      heading?.scrollIntoView({ block: 'start', behavior: reduced ? 'instant' : 'smooth' })
      heading?.focus({ preventScroll: true })
    }, 200)
  }, [navigate, reduced, userId])

  // An unknown step (old link) starts over; a step whose screen is not showing moves there.
  useEffect(() => {
    if (!mateId) return
    if (found < 0 || !atScreen) navigate(tourHref(step, context), { replace: true, state: { tourWay: way } })
  }, [found, atScreen, step, context, navigate, mateId, way])

  // Wait for the first mark on its screen (watching the page, not polling); skip the step in the direction of travel
  // when it does not show up in time.
  useEffect(() => {
    if (!atScreen || !step.marks.length) return
    const first = step.marks[0]!.targets
    let done = false
    let cancelled = false
    let frame = 0
    const settle = (found: Element) => {
      done = true
      observer.disconnect()
      // A modal opening (or any animation on the way to the target) ends first: the light aims at where the target
      // stays, not at a frame of its entrance.
      const moving = animationsAround(found)
      if (!moving.length) { window.clearTimeout(timer); setTarget({ id: step.id, element: found }); return }
      void Promise.all(moving.map((animation) => animation.finished.catch(() => undefined))).then(() => {
        if (cancelled) return
        window.clearTimeout(timer)
        setTarget({ id: step.id, element: found })
      })
    }
    // Found, it must also hold still for two frames (a modal opening, a board settling): the light then aims at where
    // it stays. Only this short check runs per frame, and only until it holds.
    let last: string | null = null
    const check = () => {
      frame = 0
      const found = findTarget(first)
      if (!found || done) { last = null; return }
      const rect = found.getBoundingClientRect()
      const place = `${Math.round(rect.left)},${Math.round(rect.top)},${Math.round(rect.width)},${Math.round(rect.height)}`
      if (place === last) { settle(found); return }
      last = place
      frame = requestAnimationFrame(check)
    }
    const observer = new MutationObserver(() => { if (!done && !frame) frame = requestAnimationFrame(check) })
    const timer = window.setTimeout(() => {
      if (done) return
      done = true
      observer.disconnect()
      const skipTo = steps[index + way] ?? (way > 0 ? steps.at(-1) : steps[0])
      if (skipTo && skipTo.id !== step.id) go(skipTo, way)
    }, step.waitMs ?? DEFAULT_WAIT_MS)
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open'] })
    check()
    return () => { cancelled = true; done = true; observer.disconnect(); window.clearTimeout(timer); cancelAnimationFrame(frame) }
  }, [atScreen, step, steps, index, go, way])

  // ── The light ──
  const dimRef = useRef<HTMLDivElement>(null)
  const ringRef = useRef<HTMLDivElement>(null)
  /** The light and what it follows; one per tour mount (a plain object, so effects can hold it). */
  const [light] = useState(() => new TourLight())
  /** The step's lit box and what the guide keeps clear (screen px), as they will be once any scroll ends. */
  const [aim, setAim] = useState<{ id: string; spot: SpotRect | null; avoid: Box[] } | null>(null)
  const stepRef = useRef(step)
  useLayoutEffect(() => { stepRef.current = step })
  useLayoutEffect(() => {
    if (!dimRef.current || !ringRef.current) return
    const start = carried && performance.now() - carried.at < CARRY_OVER_MS ? carried.spot : null
    // A resize, or a size change of what is lit: the guide is placed again (a scroll moves the light only).
    return light.attach(dimRef.current, ringRef.current, start, (box) => {
      setAim((old) => (old && box && old.id === stepRef.current.id ? { ...old, spot: box, avoid: avoidBoxes(stepRef.current.avoid) } : old))
    })
  }, [light, mateId])

  // A new screen under reduced motion: dark until its area is lit (there is no move to make). With motion the light
  // stays where it was until the new screen's first mark shows up, then moves there.
  useEffect(() => { if (reduced) light.clear() }, [light, step.screen, reduced])

  /** The step's marks that are on screen now, in order (the first is `element`). */
  const marks = useMemo(() => {
    if (!ready || !element) return []
    return step.marks.flatMap((mark, at) => {
      const found = at === 0 ? element : findTarget(mark.targets)
      // `lit`: the box around the target that is lit.
      return found ? [(mark.lit && found.closest(mark.lit)) || found] : []
    })
  }, [ready, element, step])

  // The step's area is lit (a move from the last one) and scrolled into view; the guide is placed beside it on the next
  // frame (the light has already left).
  useLayoutEffect(() => {
    if (!ready) return
    let alive = true
    let frame = 0
    const aimAt = (next: { spot: SpotRect | null; avoid: Box[] }) => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => { if (alive) setAim({ id: step.id, ...next }) })
    }
    if (!marks.length) {
      light.clear()
      aimAt({ spot: null, avoid: [] })
      return () => { alive = false; cancelAnimationFrame(frame) }
    }
    const measured = scrollingInto(marks[0]!, !reduced, () => ({ spot: spotOf(marks), avoid: avoidBoxes(step.avoid) }))
    const motion = reduced || !measured.spot ? null : { duration: moveDuration(travel(light.drawn, measured.spot)), ease: (t: number) => reachProgress(t) }
    light.lightUp(marks, motion, measured.spot)
    aimAt(measured)
    if (reduced) {
      // Reduced motion: what moves around it (a rail turning, a panel sliding in) settles, then it is placed again.
      const moving = document.getAnimations().filter((animation) => animation.playState === 'running' && Number.isFinite(Number(animation.effect?.getComputedTiming().endTime)))
      void Promise.all(moving.map((animation) => animation.finished.catch(() => undefined))).then(() => {
        if (!alive) return
        light.lightUp(marks, null)
        aimAt({ spot: spotOf(marks), avoid: avoidBoxes(step.avoid) })
      })
    }
    return () => { alive = false; cancelAnimationFrame(frame) }
  }, [ready, marks, step, reduced, light])

  // Esc ends the tour. Captured first, so a native dialog does not also take it as its own cancel.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      skip()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [skip])

  const guide = useRef<HTMLDivElement>(null)
  useEffect(() => {
    guide.current?.querySelector<HTMLButtonElement>(step.screen === 'outro' ? '[data-tour-meet]' : '[data-tour-next]')?.focus({ preventScroll: true })
  }, [step.screen])

  // ── The guide ──
  const [bubble, setBubble] = useState<{ bubble: Size; gap: number } | null>(null)
  const place = useMemo(() => {
    if (outro || !aim || aim.id !== step.id || !aim.spot || !bubble) return null
    const zoom = appZoom()
    return chooseGuidePlace(boxOf(aim.spot), { ...bubble, mascots: mascotSizes(zoom) }, {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      avoid: aim.avoid,
      margin: SIDE_PX * zoom,
      top: HEADER_PX * zoom,
      gap: SPOT_GAP_PX * zoom,
    })
  }, [outro, aim, step.id, bubble])
  const centred = outro && aim?.id === step.id
  const art = mascotArt(step.pose)

  const live = `${index + 1}/${steps.length}, ${SCREEN_LABELS[step.screen]}. ${step.say}${outro ? ' 메이트 만나러 가기 또는 다시 보기를 고를 수 있어요.' : ''}`

  // No mate to show (the server listed none, or home is still loading): say so; nothing waits or navigates.
  if (!mateId) {
    const loading = status === 'loading' || (home === null && status !== 'error')
    return (
      <div className="service-tour">
        <div className="service-tour-dim" aria-hidden="true" />
        <div className="service-tour-panel" role="dialog" aria-modal="true" aria-label="캡슐 사용법">
          <p className="service-tour-loading-text" role="status">
            {loading ? '사용법 불러오는 중' : '메이트를 불러오지 못해서 사용법을 보여 줄 수 없어요'}
          </p>
          <div className="service-tour-actions">
            <Button variant={loading ? 'ghost' : 'secondary'} size="sm" autoFocus onClick={skip}>{loading ? '그만보기' : '닫기'}</Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="service-tour" data-reduced={reduced || undefined} data-outro={centred || undefined}>
      {/* The blurred dim with its lit hole: shades and corner caps (tour-spotlight.ts). */}
      <div ref={dimRef} className="service-tour-dim" data-shades="" aria-hidden="true">
        <div className="service-tour-shade" data-side="top" />
        <div className="service-tour-shade" data-side="bottom" />
        <div className="service-tour-shade" data-side="left" />
        <div className="service-tour-shade" data-side="right" />
        <div className="service-tour-corner" data-corner="tl" />
        <div className="service-tour-corner" data-corner="tr" />
        <div className="service-tour-corner" data-corner="bl" />
        <div className="service-tour-corner" data-corner="br" />
      </div>
      <div ref={ringRef} className="service-tour-spot" aria-hidden="true" />

      <TourGuide
        ref={guide}
        say={step.say}
        note={step.note}
        index={index}
        total={steps.length}
        title={SCREEN_LABELS[step.screen]}
        live={live}
        place={place}
        center={centred}
        narrow={Boolean(step.narrow)}
        art={art}
        reduced={reduced}
        onMeasure={setBubble}
        actions={{
          onSkip: skip,
          onPrevious: previous ? () => go(previous, -1) : null,
          onNext: next ? () => go(next, 1) : null,
          onAgain: () => go(steps[0]!, 1),
          onMeet: meetMates,
        }}
      />
    </div>
  )
}

/**
 * The lit hole and what it follows: the elements lit now, re-measured on a scroll, a resize or a size change of them
 * (once per frame at most), never per frame otherwise.
 */
class TourLight {
  private spotlight: Spotlight | null = null
  private lit: readonly Element[] = []
  private resize: ResizeObserver | null = null

  /** Where the hole is drawn now (a closed hole in the middle when none is mounted). */
  get drawn(): SpotRect {
    return this.spotlight?.drawn ?? { left: Math.round(innerWidth / 2), top: Math.round(innerHeight / 2), width: 0, height: 0 }
  }

  /**
   * Mounts on the dim and the ring (the hole starts at `start`, else closed); `onChange` hears a resize or a size change
   * of what is lit (not a scroll). Returns the cleanup.
   */
  attach(dim: HTMLElement, ring: HTMLElement, start: SpotRect | null, onChange: (box: SpotRect | null) => void) {
    const spotlight = new Spotlight(dim, ring, start)
    this.spotlight = spotlight
    let frame = 0
    let report = false
    const follow = (changed: boolean) => {
      report ||= changed
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        const tell = report
        report = false
        // Lit elements taken out of the page (the screen changed): the hole stays where it is until the next lightUp.
        if (!this.lit.length || !this.lit.some((node) => node.isConnected)) return
        const box = spotOf(this.lit)
        // At rest the hole moves there at once; mid-move the move bends onto it (tour-spotlight.ts).
        spotlight.follow(box)
        if (tell) onChange(box)
      })
    }
    const onScroll = () => follow(false)
    // The observer's first note on each element is only its size now (and a scroll may be under way): told only when a
    // size really changes.
    const sizes = new WeakMap<Element, string>()
    const onSize = (entries: ResizeObserverEntry[]) => {
      let changed = false
      for (const entry of entries) {
        const size = `${Math.round(entry.contentRect.width)}x${Math.round(entry.contentRect.height)}`
        const before = sizes.get(entry.target)
        sizes.set(entry.target, size)
        if (before !== undefined && before !== size) changed = true
      }
      follow(changed)
    }
    const onResize = () => { spotlight.resize(); follow(true) }
    this.resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onSize)
    for (const node of this.lit) this.resize?.observe(node)
    window.addEventListener('scroll', onScroll, { capture: true, passive: true })
    window.addEventListener('resize', onResize)
    return () => {
      carried = { spot: spotlight.drawn, at: performance.now() }
      window.removeEventListener('scroll', onScroll, { capture: true })
      window.removeEventListener('resize', onResize)
      this.resize?.disconnect()
      this.resize = null
      cancelAnimationFrame(frame)
      spotlight.dispose()
      if (this.spotlight === spotlight) this.spotlight = null
    }
  }

  /**
   * Lights `elements` (moving there when `motion` is given) and follows them from now on. `aim`: their box once a scroll
   * that has just started ends (the move heads there, then bends onto where they are).
   */
  lightUp(elements: readonly Element[], motion: { duration: number; ease: (t: number) => number } | null, aim: SpotRect | null = null) {
    this.lit = elements
    this.resize?.disconnect()
    for (const node of elements) this.resize?.observe(node)
    this.spotlight?.place(aim ?? spotOf(elements), motion)
  }

  /** Dark again: nothing lit. */
  clear() {
    this.lit = []
    this.resize?.disconnect()
    this.spotlight?.place(null)
  }
}
