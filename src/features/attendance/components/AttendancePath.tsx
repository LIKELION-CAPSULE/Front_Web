import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type PointerEvent } from 'react'
import roadArt from '@/assets/attendance/path/attendance-path-road.webp'
import capsuleArt from '@/assets/attendance/path/reward-capsule.webp'
import idleArt from '@/assets/attendance/path/chaerin-idle.webp'
import walkArt from '@/assets/attendance/path/chaerin-walk.webp'
import padData from '@/assets/attendance/path/pads.json'
import { MateDialogue } from '@/features/auth/login-variants/MateDialogue'
import { cn } from '@/shared/lib/cn'
import { useReducedMotion } from '@/shared/lib/use-reduced-motion'
import { Icon } from '@/shared/ui/Icon'
import { ATTENDANCE_PATH_LINES, MILESTONE_DAYS } from '../attendance-config'
import '../attendance-path.css'
import '@/styles/pixel-font.css'

type Point = { x: number; y: number }
/** A spot on the road: its top face's centre and the pad's width, in % of the art; `via`: the road walked to it. */
type Spot = Point & { day: number; w: number; via?: readonly Point[] }
type Speech = { id: number; text: string }

/**
 * Everything about the road comes from pads.json (written with the art by scripts/render-attendance-path.py), so a new
 * render only swaps that file and the image. Day 0 is the start spot; days 1–14 are pads.
 */
const ART = { width: padData.width, height: padData.height }
const SPOTS: readonly Spot[] = [padData.start, ...padData.pads]
const LAST = SPOTS.length - 1
/** The window onto the art keeps the 7-day art's 16:10 at the art's full height; the rest scrolls sideways. */
const WINDOW_RATIO = 1600 / 1000
/** The window's width as a share of the art's. */
const VIEW = Math.min(1, (ART.height * WINDOW_RATIO) / ART.width)
/** How far the art scrolls, as a share of its width. */
const MAX_SCROLL = 1 - VIEW
/** One step along the road, as a share of the art's width (the keyboard moves by this). */
const STEP = Math.abs(SPOTS[2]!.x - SPOTS[1]!.x) / 100
/** Art pixels → % of the art. */
const toX = (px: number) => (px / ART.width) * 100
const toY = (px: number) => (px / ART.height) * 100

/** Walking from one pad to the next; a longer way (the dip after day 7) takes longer at the same pace. */
const WALK_MS = 900
/** The art scrolls by this when nothing else sets the pace. */
const SCROLL_MS = 450
/** Day 7 and 14: the capsule floats out from behind her, shakes with light, then bursts open into stars. */
const CAPSULE_MS = { out: 650, shake: 800, open: 450 } as const
/**
 * The reward capsule layer (208×244 in art pixels, cut from the 7-day art) over each reward day, its foot 50 px above
 * the pad. The last day's is full size, the middle one a little smaller.
 */
const CAPSULE_ART = { width: 208, height: 244, gap: 50 } as const
const CAPSULES = MILESTONE_DAYS.filter((day) => day >= 1 && day <= LAST).map((day) => {
  const scale = day === LAST ? 1 : 0.8
  const spot = SPOTS[day]!
  const width = CAPSULE_ART.width * scale
  const height = CAPSULE_ART.height * scale
  const top = spot.y - toY(height + CAPSULE_ART.gap * scale)
  return {
    day,
    left: spot.x - toX(width) / 2,
    top,
    width: toX(width),
    // Where it opens: one capsule-width left of where it floats, at its middle (the old art's 26% burst at full size).
    burst: { x: spot.x - toX(width), y: top + toY(height * 0.42), size: toX(416 * scale) },
  }
})
/** Stars that fly out of the opened capsule. */
const SPARKS = Array.from({ length: 10 }, (_, index) => {
  const angle = (index / 10) * Math.PI * 2 - Math.PI / 2
  const distance = 7 + (index % 3) * 2.5
  return { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance * 0.8, size: 0.9 + (index % 2) * 0.5 }
})

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const spotFor = (days: number) => SPOTS[clamp(days, 0, LAST)]!
const place = (point: Point) => ({ left: `${point.x}%`, top: `${point.y}%` })
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
/** The scroll that puts a spot in the middle of the window (as near as the ends allow). */
const centreOn = (spot: Point) => clamp(spot.x / 100 - VIEW / 2, 0, MAX_SCROLL)
const distance = (a: Point, b: Point) => Math.hypot(((a.x - b.x) / 100) * ART.width, ((a.y - b.y) / 100) * ART.height)
const STEP_PX = distance(SPOTS[1]!, SPOTS[2]!)
/** Whether the window is at the road's start or end (no more to see that way). */
const endsOf = (value: number) => ({ start: value <= 0.0005, end: value >= MAX_SCROLL - 0.0005 })
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)

/** What she says where she stands: the day's line once it is reached, a nudge while today is still open. */
function lineFor(days: number, checkedInToday: boolean) {
  if (checkedInToday && days > 0) return ATTENDANCE_PATH_LINES.days[days - 1] ?? ATTENDANCE_PATH_LINES.days.at(-1)!
  if (days === 0) return ATTENDANCE_PATH_LINES.start
  return days >= LAST ? ATTENDANCE_PATH_LINES.completed : ATTENDANCE_PATH_LINES.waiting
}

function characterLabel(days: number) {
  return days === 0 ? '출발 자리에서 첫 출석을 기다리는 채린' : `${days}일차 발판에 서 있는 채린`
}

/** Where her line sits over her head: clear of the window's edges and of a capsule just ahead. */
function bubbleAlign(days: number) {
  const stand = spotFor(days)
  const within = (stand.x / 100 - centreOn(stand)) / VIEW
  if (within < 0.3) return 'start'
  if (within > 0.72) return 'end'
  const ahead = CAPSULES.find((capsule) => capsule.day > days)
  if (ahead?.day === days + 1) return 'before-capsule'
  if (ahead && ahead.day === days + 2) return 'left'
  return undefined
}

/**
 * The hero's attendance path: a start spot and 14 pads on a long road, seen through a window that scrolls sideways
 * (drag, horizontal wheel or trackpad, the arrow buttons, or ←/→/Home/End while an arrow button has focus). It opens centred on 채린,
 * standing on the last day attended (the start spot before the first), saying the day's line in the login screen's
 * dialogue box. When `streak` goes up by one she walks to the next pad and the road follows her; reaching day 7 or 14
 * opens that day's capsule. Any other change (first load, a jump) just puts her there. Under reduced motion nothing
 * moves: she is there and the road is scrolled at once.
 */
export function AttendancePath({ streak, checkedInToday, className }: {
  /** Days attended, 0–14. */
  streak: number
  checkedInToday: boolean
  className?: string
}) {
  const reduced = useReducedMotion()
  const days = clamp(Math.trunc(streak) || 0, 0, LAST)
  const root = useRef<HTMLDivElement>(null)
  const walker = useRef<HTMLDivElement>(null)
  const hop = useRef<HTMLDivElement>(null)
  const shadow = useRef<HTMLSpanElement>(null)
  const capsules = useRef(new Map<number, HTMLDivElement>())
  const burst = useRef<HTMLSpanElement>(null)
  const sparks = useRef<HTMLDivElement>(null)
  // The streak she is drawn at, so a +1 can be told apart from a load or a reset.
  const drawn = useRef(days)
  const checked = useRef(checkedInToday)
  const speechId = useRef(0)
  const [speech, setSpeech] = useState<Speech | null>(null)
  const [firstLine] = useState(() => lineFor(days, checkedInToday))

  // ── Scrolling: a share of the art's width, written straight to the DOM (no render per frame) ──
  const [opened] = useState(() => centreOn(spotFor(days)))
  const scroll = useRef(opened)
  const tween = useRef<number | null>(null)
  const drag = useRef<{ id: number; x: number; from: number; width: number; moved: boolean } | null>(null)
  const [ends, setEnds] = useState(() => endsOf(opened))

  const apply = useCallback((value: number) => {
    const next = clamp(value, 0, MAX_SCROLL)
    scroll.current = next
    root.current?.style.setProperty('--path-scroll', String(next))
    const { start, end } = endsOf(next)
    setEnds((current) => (current.start === start && current.end === end ? current : { start, end }))
  }, [])
  const stopTween = useCallback(() => {
    if (tween.current !== null) cancelAnimationFrame(tween.current)
    tween.current = null
  }, [])
  /** Scrolls to `target`, eased over `ms` (at once under reduced motion). */
  const scrollTo = useCallback((target: number, ms = SCROLL_MS) => {
    stopTween()
    const to = clamp(target, 0, MAX_SCROLL)
    const from = scroll.current
    if (reduced || ms <= 0 || Math.abs(to - from) < 0.0005) {
      apply(to)
      return
    }
    const begin = performance.now()
    const frame = (now: number) => {
      const t = Math.min(1, (now - begin) / ms)
      apply(from + (to - from) * easeInOut(t))
      tween.current = t < 1 ? requestAnimationFrame(frame) : null
    }
    tween.current = requestAnimationFrame(frame)
  }, [apply, reduced, stopTween])
  /** The art's width on screen, for turning pointer and wheel pixels into scroll. */
  /** On-screen px per path unit (pointer deltas are on screen, enlarged by the wide-window zoom with the track). */
  const trackWidth = () => (root.current?.getBoundingClientRect().width || 1) / VIEW

  useLayoutEffect(() => {
    apply(scroll.current)
    return stopTween
  }, [apply, stopTween])

  // A horizontal wheel or trackpad swipe scrolls the road; a vertical one is left to the page.
  useEffect(() => {
    const element = root.current
    if (!element) return
    const onWheel = (event: WheelEvent) => {
      // Pixel deltas are on screen: measured against the track's on-screen width (× the wide-window zoom, app-zoom.ts).
      const width = element.getBoundingClientRect().width || 1
      const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? width : 1
      const sideways = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.shiftKey ? event.deltaY : 0
      if (!sideways) return
      const next = clamp(scroll.current + (sideways * scale * VIEW) / width, 0, MAX_SCROLL)
      if (next === scroll.current) return
      event.preventDefault()
      stopTween()
      apply(next)
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [apply, stopTween])

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as Element).closest('button')) return
    stopTween()
    drag.current = { id: event.pointerId, x: event.clientX, from: scroll.current, width: trackWidth(), moved: false }
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current
    if (!current || current.id !== event.pointerId) return
    const dx = event.clientX - current.x
    if (!current.moved && Math.abs(dx) < 4) return
    if (!current.moved) {
      current.moved = true
      event.currentTarget.setPointerCapture(event.pointerId)
      event.currentTarget.dataset.dragging = ''
    }
    apply(current.from - dx / current.width)
  }
  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id !== event.pointerId) return
    drag.current = null
    delete event.currentTarget.dataset.dragging
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!(event.target as Element).closest('.attendance-path-nav')) return
    const target = { ArrowLeft: scroll.current - STEP, ArrowRight: scroll.current + STEP, Home: 0, End: MAX_SCROLL }[event.key]
    if (target === undefined) return
    event.preventDefault()
    scrollTo(target, SCROLL_MS * 0.6)
  }
  const page = (direction: -1 | 1) => scrollTo(scroll.current + direction * VIEW * 0.6)
  // An arrow turns off at its end and the browser drops its focus: the other one takes it instead of the page.
  const prev = useRef<HTMLButtonElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const focusedNav = useRef<HTMLButtonElement | null>(null)
  const onNavFocus = (event: FocusEvent<HTMLButtonElement>) => { focusedNav.current = event.currentTarget }
  // Losing focus by being turned off keeps the record, so the effect below can hand focus over.
  const onNavBlur = (event: FocusEvent<HTMLButtonElement>) => { if (!event.currentTarget.disabled) focusedNav.current = null }
  useEffect(() => {
    const had = focusedNav.current
    const lost = (button: HTMLButtonElement | null) => !!button && had === button && document.activeElement !== button
    if (ends.start && lost(prev.current)) next.current?.focus()
    else if (ends.end && lost(next.current)) prev.current?.focus()
  }, [ends])

  // ── 채린 ──
  const say = useCallback((text: string) => setSpeech({ id: ++speechId.current, text }), [])
  const endSpeech = useCallback((id: number) => setSpeech((current) => (current?.id === id ? null : current)), [])

  useLayoutEffect(() => {
    checked.current = checkedInToday
  }, [checkedInToday])

  // Her line for the day, shortly after the path appears.
  useEffect(() => {
    const timer = setTimeout(() => say(firstLine), 600)
    return () => clearTimeout(timer)
  }, [say, firstLine])

  // The pose lives on the DOM (data-pose) rather than in state: both images stay mounted and loaded, so the swap
  // never waits on a decode. The capsule likewise stays drawn while it opens (data-opening).
  useLayoutEffect(() => {
    const from = drawn.current
    drawn.current = days
    const walkerBox = walker.current
    if (from === days || !walkerBox) return
    const line = () => lineFor(days, checked.current)
    const start = spotFor(from)
    const end = spotFor(days)

    // A jump, a reset or reduced motion: she is simply there, the road with her, and she says the day's line.
    if (reduced || days !== from + 1) {
      scrollTo(centreOn(end), 0)
      const timer = setTimeout(() => say(line()), reduced ? 0 : 300)
      return () => clearTimeout(timer)
    }

    let live = true
    const running: Animation[] = []
    // The old line goes as she sets off; the new one comes when she gets there.
    const hush = setTimeout(() => setSpeech(null), 0)
    const play = (element: Element | null, keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
      if (!element) return Promise.resolve()
      const animation = element.animate(keyframes, options)
      running.push(animation)
      return animation.finished.then(() => undefined, () => undefined)
    }
    const capsuleBox = capsules.current.get(days) ?? null
    if (capsuleBox) capsuleBox.dataset.opening = ''

    // Along the road: straight to the next pad, or over the dip after day 7 through its `via` points.
    const points = [start, ...(end.via ?? []), end]
    const legs = points.slice(1).map((point, index) => distance(points[index]!, point))
    const length = legs.reduce((sum, leg) => sum + leg, 0)
    const walkMs = WALK_MS * Math.max(1, length / STEP_PX)
    const hops = Math.max(1, Math.round(walkMs / WALK_MS))
    let travelled = 0
    const path: Keyframe[] = points.map((point, index) => {
      if (index) travelled += legs[index - 1]!
      return { ...place(point), offset: length ? travelled / length : index / (points.length - 1) }
    })
    walkerBox.dataset.pose = 'walk'
    // The road follows her when she would leave the middle of the window.
    scrollTo(centreOn(end), walkMs)

    async function openCapsule(box: HTMLDivElement) {
      const image = box.querySelector('img')
      if (!image) return
      // The glow colour is the capsule's resolved `color` (attendance-path.css), so it follows the tokens.
      const glow = getComputedStyle(box).color
      // Out from behind her into the open sky on her left, tilting as it goes.
      await play(box, [
        { transform: 'translate(0, 0) rotate(0deg)' },
        { transform: 'translate(-100%, -8%) rotate(-10deg)' },
      ], { duration: CAPSULE_MS.out, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' })
      if (!live) return
      // Something inside wants out: it shakes, and light leaks around it.
      await play(image, [
        { transform: 'rotate(0deg) scale(1)', filter: 'brightness(1) drop-shadow(0 0 0 transparent)' },
        { transform: 'rotate(-7deg) scale(1.03)', filter: `brightness(1.1) drop-shadow(0 0 8px ${glow})`, offset: 0.2 },
        { transform: 'rotate(6deg) scale(1.05)', filter: `brightness(1.2) drop-shadow(0 0 12px ${glow})`, offset: 0.4 },
        { transform: 'rotate(-5deg) scale(1.07)', filter: `brightness(1.3) drop-shadow(0 0 16px ${glow})`, offset: 0.6 },
        { transform: 'rotate(4deg) scale(1.09)', filter: `brightness(1.4) drop-shadow(0 0 20px ${glow})`, offset: 0.8 },
        { transform: 'rotate(0deg) scale(1.1)', filter: `brightness(1.5) drop-shadow(0 0 24px ${glow})` },
      ], { duration: CAPSULE_MS.shake, easing: 'ease-in-out', fill: 'forwards' })
      if (!live) return
      // It bursts open: a flash, stars flying out, and the capsule itself dissolving into the light.
      void play(burst.current, [
        { opacity: 0, transform: 'translate(-50%, -50%) scale(0.3)' },
        { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', offset: 0.3 },
        { opacity: 0, transform: 'translate(-50%, -50%) scale(1.8)' },
      ], { duration: 1300, easing: 'ease-out' })
      for (const [index, star] of Array.from(sparks.current?.children ?? []).entries()) {
        const { x, y } = SPARKS[index]!
        void play(star, [
          { opacity: 0, transform: 'translate(-50%, -50%) scale(0.3) rotate(0deg)' },
          { opacity: 1, transform: `translate(calc(-50% + ${x * 0.4}cqw), calc(-50% + ${y * 0.4}cqw)) scale(1) rotate(40deg)`, offset: 0.25 },
          { opacity: 0, transform: `translate(calc(-50% + ${x}cqw), calc(-50% + ${y + 3}cqw)) scale(0.6) rotate(140deg)` },
        ], { duration: 1100 + (index % 3) * 150, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' })
      }
      await play(image, [
        { transform: 'rotate(0deg) scale(1.1)', opacity: 1, filter: `brightness(1.5) drop-shadow(0 0 24px ${glow})` },
        { transform: 'rotate(0deg) scale(1.45)', opacity: 0, filter: `brightness(2.4) drop-shadow(0 0 32px ${glow})` },
      ], { duration: CAPSULE_MS.open, easing: 'ease-out', fill: 'forwards' })
      if (!live) return
      // Opened: hide it, then drop the held frames.
      delete box.dataset.opening
      for (const animation of [...box.getAnimations(), ...image.getAnimations()]) {
        if (!(animation instanceof CSSAnimation)) animation.cancel()
      }
      await wait(350)
    }

    void Promise.all([
      play(walkerBox, path, { duration: walkMs, easing: hops > 1 ? 'linear' : 'ease-in-out' }),
      // Two little hops a step.
      play(hop.current, [
        { transform: 'translateY(0)', easing: 'ease-out' },
        { transform: 'translateY(-7%)', easing: 'ease-in' },
        { transform: 'translateY(0)', easing: 'ease-out' },
        { transform: 'translateY(-7%)', easing: 'ease-in' },
        { transform: 'translateY(0)' },
      ], { duration: walkMs / hops, iterations: hops }),
      play(shadow.current, [{ scale: '1' }, { scale: '0.82' }, { scale: '1' }, { scale: '0.82' }, { scale: '1' }], { duration: walkMs / hops, iterations: hops }),
    ]).then(async () => {
      if (!live) return
      delete walkerBox.dataset.pose
      if (capsuleBox) await openCapsule(capsuleBox)
      if (live) say(line())
    })

    return () => {
      live = false
      clearTimeout(hush)
      for (const animation of running) animation.cancel()
      delete walkerBox.dataset.pose
      if (capsuleBox) delete capsuleBox.dataset.opening
    }
  }, [days, reduced, say, scrollTo])

  const label = characterLabel(days)
  const stand = spotFor(days)
  const opening = CAPSULES.find((capsule) => capsule.day >= days) ?? CAPSULES.at(-1)
  const waiting = CAPSULES.filter((capsule) => capsule.day > days).map((capsule) => `${capsule.day}일차`)

  return (
    <div
      ref={root}
      className={cn('attendance-path', className)}
      role="group"
      aria-label={`출석 길, ${days}일차까지 출석`}
      data-at-start={ends.start || undefined}
      data-at-end={ends.end || undefined}
      style={{ '--path-view': VIEW, '--path-scroll': opened } as CSSProperties}
      onKeyDown={onKeyDown}
    >
      {/* Dragged with a pointer; from the keyboard, the arrow buttons (and ←/→/Home/End while one has focus). */}
      <div
        className="attendance-path-scroller"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        {/* The road, pads and capsules: faded at the window's sides where there is more to see. */}
        <div className="attendance-path-scene">
          <div className="attendance-path-track">
            <img
              className="attendance-path-art"
              src={roadArt}
              width={ART.width}
              height={ART.height}
              alt={waiting.length ? `14일 출석 길, ${waiting.join('와 ')} 위에 보상 캡슐` : '14일 출석 길'}
              decoding="async"
              draggable={false}
            />

            <div className="attendance-path-pads" aria-hidden="true">
              {SPOTS.slice(1).map((pad, index) => {
                const state = index < days ? 'done' : index === days && !checkedInToday ? 'today' : 'upcoming'
                return (
                  <span
                    key={pad.day}
                    className="attendance-path-pad"
                    data-state={state}
                    data-reward={CAPSULES.some((capsule) => capsule.day === pad.day) || undefined}
                    style={{ ...place(pad), width: `${pad.w * 1.04}%` }}
                  >
                    <span className="attendance-path-day">{pad.day}일차</span>
                    {state === 'done' && (
                      <span className="attendance-path-check">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round">
                          <path d="M5 12.5l4.5 4.5L19 7.5" />
                        </svg>
                      </span>
                    )}
                  </span>
                )
              })}
            </div>

            {CAPSULES.map((capsule) => (
              <div
                key={capsule.day}
                ref={(element) => {
                  if (element) capsules.current.set(capsule.day, element)
                  else capsules.current.delete(capsule.day)
                }}
                className="attendance-path-capsule"
                data-day={capsule.day}
                data-reached={days >= capsule.day || undefined}
                style={{ left: `${capsule.left}%`, top: `${capsule.top}%`, width: `${capsule.width}%` }}
                aria-hidden="true"
              >
                <img src={capsuleArt} width={CAPSULE_ART.width} height={CAPSULE_ART.height} alt="" draggable={false} />
              </div>
            ))}
          </div>
        </div>

        {/* 채린 and the capsule's light: not faded, and free to rise over the window's top (her line on a hilltop). */}
        <div className="attendance-path-actors">
          <div className="attendance-path-track">
            <div ref={walker} className="attendance-path-walker" data-bubble={bubbleAlign(days)} style={place(stand)}>
              <span ref={shadow} className="attendance-path-shadow" aria-hidden="true" />
              {/* Over her head, so it goes where she goes; it stays still while she breathes or hops. */}
              <div className="attendance-path-dialogue">
                {speech && (
                  <MateDialogue
                    key={speech.id}
                    id={speech.id}
                    name={ATTENDANCE_PATH_LINES.speaker}
                    text={speech.text}
                    reducedMotion={reduced}
                    onDone={endSpeech}
                  />
                )}
              </div>
              <div ref={hop} className="attendance-path-hop">
                <div className="attendance-path-breathe">
                  <img className="attendance-path-pose" data-pose="idle" src={idleArt} width={357} height={600} alt={label} draggable={false} />
                  <img className="attendance-path-pose" data-pose="walk" src={walkArt} width={431} height={600} alt={label} draggable={false} />
                </div>
              </div>
            </div>

            {/* Where a capsule opens: the sky left of its pad, clear of her. */}
            {opening && (
              <>
                <span
                  ref={burst}
                  className="attendance-path-burst"
                  style={{ left: `${opening.burst.x}%`, top: `${opening.burst.y}%`, width: `${opening.burst.size}%` }}
                  aria-hidden="true"
                />
                <div ref={sparks} className="attendance-path-sparks" style={{ left: `${opening.burst.x}%`, top: `${opening.burst.y}%` }} aria-hidden="true">
                  {SPARKS.map((spark, index) => (
                    <span key={index} style={{ width: `${spark.size}cqw` }} />
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <button ref={prev} type="button" className="attendance-path-nav" data-side="prev" aria-label="앞쪽 길 보기" title="앞쪽 길 보기" disabled={ends.start} onClick={() => page(-1)} onFocus={onNavFocus} onBlur={onNavBlur}>
        <Icon name="chevron" size={18} />
      </button>
      <button ref={next} type="button" className="attendance-path-nav" data-side="next" aria-label="뒤쪽 길 보기" title="뒤쪽 길 보기" disabled={ends.end} onClick={() => page(1)} onFocus={onNavFocus} onBlur={onNavBlur}>
        <Icon name="chevron" size={18} />
      </button>

      {/* The typed box is aria-hidden; screen readers hear the whole line once here. */}
      <p className="sr-only" aria-live="polite">{speech ? `${ATTENDANCE_PATH_LINES.speaker}: ${speech.text}` : ''}</p>
    </div>
  )
}
