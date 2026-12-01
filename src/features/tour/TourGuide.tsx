import { useCallback, useEffect, useRef, useState, type CSSProperties, type Ref } from 'react'
import { Button } from '@/shared/ui/Button'
import { appZoom } from '@/shared/lib/app-zoom'
import type { GuidePlace, Size } from './tour-placement'
import type { MascotArt } from './tour-mascot'

/** Between the bubble and the mascot (service-tour.css `.tour-guide` gap, CSS px). */
export const GUIDE_GAP = 4

type Actions = {
  onSkip: () => void
  onPrevious: (() => void) | null
  onNext: (() => void) | null
  onAgain: () => void
  onMeet: () => void
}

/**
 * The tour's guide (user decision 2026-11-30): the 캡슐 마스코트, large, with a large dark speech bubble beside it — a bold
 * title and the line under it (2026-12-01), an optional 「눌러 보세요」 hint, the progress dots and 「그만보기 · 이전 · 다음」
 * under it (no separate control bar). The last step is a card in the middle of the screen: the mascot cheering over the
 * title, the line, the small notes and 「메이트 만나러 가기」.
 *
 * Placed by the controller (`place`, screen px; tour-placement.ts); hidden (still focusable) while the next step's
 * target is awaited. The bubble's size is reported for the placement (`onMeasure`, screen px); the mascot's size comes
 * with the place (it shrinks where the room is tight).
 */
export function TourGuide({ heading, say, notes, hint, index, total, screen, live, place, center, narrow, art, reduced, actions, onMeasure, ref }: {
  /** The bold first line. */
  heading: string
  say: string
  /** Small lines under it (the last card). */
  notes?: readonly string[]
  /** An invitation under the line (「메이트를 눌러 보세요」). */
  hint?: string
  index: number
  total: number
  /** The step's screen (in the dialog's name). */
  screen: string
  /** Announced on every step (aria-live). */
  live: string
  place: GuidePlace | null
  center: boolean
  /** A narrower bubble (tour-steps.ts `narrow`). */
  narrow: boolean
  art: MascotArt
  reduced: boolean
  actions: Actions
  onMeasure: (parts: { bubble: Size; gap: number }) => void
  ref?: Ref<HTMLDivElement>
}) {
  const shown = center || place !== null
  // While hidden (the next screen's target is awaited) it stays where it was and fades out.
  const [held, setHeld] = useState(place)
  if (place && place !== held) setHeld(place)
  // Glides from place to place only once it has been shown a frame (a new screen: it fades in at its new place).
  const placed = shown && !center
  const [glide, setGlide] = useState(false)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setGlide(placed && !reduced))
    return () => cancelAnimationFrame(frame)
  }, [placed, reduced])

  const bubble = useRef<HTMLDivElement | null>(null)
  const last = useRef('')
  const measure = useCallback(() => {
    if (center || !bubble.current) return
    const zoom = appZoom()
    const parts = { bubble: { width: bubble.current.offsetWidth * zoom, height: bubble.current.offsetHeight * zoom }, gap: GUIDE_GAP * zoom }
    const key = JSON.stringify(parts)
    if (key === last.current || !parts.bubble.width) return
    last.current = key
    onMeasure(parts)
  }, [center, onMeasure])
  useEffect(() => {
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    if (bubble.current) observer.observe(bubble.current)
    return () => observer.disconnect()
  }, [measure, narrow])

  // The mascot looks at its bubble (and the lit area beyond it); the card in the middle shows it as drawn.
  const at = place ?? held
  const looks = at?.mascot === 'left' ? 'right' : 'left'
  const flip = !center && art.facing !== looks
  const zoom = appZoom()
  const style = !center && at
    ? ({ transform: `translate3d(${at.left / zoom}px, ${at.top / zoom}px, 0)`, '--tour-mascot-height': `${Math.round(at.size.height / zoom)}px` } as CSSProperties)
    : undefined

  return (
    <div
      ref={ref}
      className="tour-guide"
      data-layout={center ? 'center' : (at?.layout ?? 'row')}
      data-mascot={at?.mascot ?? 'right'}
      data-narrow={(narrow && !center) || undefined}
      data-shown={shown || undefined}
      data-glide={(glide && placed) || undefined}
      style={style}
    >
      <div
        ref={bubble}
        className="tour-guide-bubble"
        role="dialog"
        aria-modal="true"
        aria-labelledby="service-tour-title"
        aria-describedby="service-tour-description"
      >
        <h2 id="service-tour-title" className="sr-only">
          캡슐 사용법 <span className="service-tour-count">{index + 1} / {total}</span> {screen}
        </h2>
        <p id="service-tour-description" className="sr-only" aria-live="polite" aria-atomic="true">{live}</p>
        <div key={`${heading}|${say}`} className="tour-guide-text">
          <p className="tour-guide-title">{heading}</p>
          <p className="tour-guide-say">{say}</p>
        </div>
        {hint && !center && <p className="tour-guide-hint">{hint}</p>}
        {center && notes?.map((note) => <p key={note} className="tour-guide-note">{note}</p>)}
        <div className="tour-guide-foot">
          {!center && (
            <ol className="tour-guide-dots" aria-hidden="true">
              {Array.from({ length: total }, (_, at) => (
                <li key={at} data-state={at === index ? 'current' : at < index ? 'done' : undefined} />
              ))}
            </ol>
          )}
          <div className="tour-guide-actions">
            {center ? (
              <>
                {actions.onPrevious && <Button variant="ghost" size="sm" data-tour-prev onClick={actions.onPrevious}>이전</Button>}
                <Button variant="secondary" size="md" onClick={actions.onAgain}>다시 보기</Button>
                <Button size="md" data-tour-meet onClick={actions.onMeet}>메이트 만나러 가기</Button>
              </>
            ) : (
              <>
                <Button variant="ghost" size="sm" data-tour-skip onClick={actions.onSkip}>그만보기</Button>
                {actions.onPrevious && <Button variant="ghost" size="sm" data-tour-prev onClick={actions.onPrevious}>이전</Button>}
                <Button size="sm" data-tour-next onClick={() => actions.onNext?.()}>다음</Button>
              </>
            )}
          </div>
        </div>
      </div>
      <img
        key={art.src}
        className="tour-guide-mascot"
        src={art.src}
        width={400}
        height={504}
        alt=""
        aria-hidden="true"
        draggable={false}
        data-flip={flip || undefined}
        data-pose={art.pose}
      />
    </div>
  )
}
