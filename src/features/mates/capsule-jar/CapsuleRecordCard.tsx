import { useEffect, useId, useLayoutEffect, useRef, type CSSProperties } from 'react'
import { Link } from 'react-router'
import { Icon } from '@/shared/ui/Icon'
import { capsuleLogo } from '@/shared/design/brand-logo'
import { useReducedMotion } from '@/shared/lib/use-reduced-motion'
import { duration } from '@/shared/lib/format'
import { appZoom, VIEWPORT_HEIGHT, VIEWPORT_WIDTH } from '@/shared/lib/app-zoom'
import { capsuleFoil, capsulePaletteFoil, capsulePaletteFoilGradient } from '@/features/reports/capsule-card-material'
import { useCapsuleCardTilt } from '@/features/reports/capsule-card-tilt'
import '@/features/reports/capsule-card-effects.css'
import { formatCapsuleClockRange, formatCapsuleDate, withParticle } from './capsule-jar-data.ts'
import { capsulesForConnection } from './capsule-floor-layout.ts'
import { capsuleBandTheme, capsuleJarTheme } from './capsule-jar-theme.ts'
import { capsuleBand, keepsakeTitle } from './capsule-moments.ts'
import type { CapsuleRecord } from './capsule-jar-types.ts'
import { mateHandwriting } from '../catalog.ts'
import { HandText } from '../components/HandText.tsx'
import { useHandwriting } from '../use-handwriting.ts'
import type { HandwritingId } from '../handwriting.ts'
import './capsule-record-card.css'

/** The mate's line on the card, in her handwriting font when she has one (handwriting.ts). */
function CardLine({ line, handwriting }: { line: string; handwriting?: HandwritingId }) {
  const { hand, pending } = useHandwriting(handwriting, line)
  return (
    <blockquote className="record-holo-line" data-hand={hand} data-hand-pending={pending || undefined}>
      <p><HandText text={line} hand={hand} /></p>
    </blockquote>
  )
}

export type CapsuleRecordPager = { index: number; count: number; onPrevious: () => void; onNext: () => void }

/**
 * Record card of one capsule (one connection), as a collectible card: the capsule emblem with a faint CAPSULE mark,
 * 「{메이트}와의 캡슐」, the date, time of day and range, time together, the bundle's capsule count, the mate's line
 * and a link to the full connection record.
 *
 * The card material is the capsule card's (reports: capsule-card-effects.css, the tilt hook), with the foil kept to
 * the palette's violet and white: it tilts and catches the light with the pointer, and the same way with keyboard
 * focus; reduced motion keeps it flat. It appears out of the opened capsule's light: a flash at that point, the card
 * turning in as it grows into the middle of the window, then one sweep of light across it.
 *
 * A native modal `<dialog>` (like the shared Dialog): the page behind it is inert, Tab stays inside, focus starts on
 * 「닫기」, Esc / a click outside the card / 닫기 close it, and the opener restores focus. Esc is taken on `keydown`
 * (the browser's own close request — `cancel` — stays as a fallback, e.g. a back gesture), and closing leaves the modal
 * state at once: while the card folds away the page already takes clicks and keys again, and focus is back on the
 * opener. Opened again while folding, it is modal again. The dialog covers its frame (the scene, `frame="parent"`) or
 * the whole window (`frame="viewport"`), so the card can still unfold beside the pile.
 *
 * Reused by the records calendar (a day's connections, with `pager`) through `capsuleFromStudyRecord`.
 */
export function CapsuleRecordCard({
  capsule,
  mateName,
  mateId,
  placement,
  phase,
  animated,
  origin = null,
  getOriginFrame,
  onClose,
  frame = 'parent',
  pager,
  keepsakeHours,
}: {
  capsule: CapsuleRecord
  mateName: string
  /** Mate colours for the card's capsule mark when it is shown outside the capsule scene. */
  mateId?: string
  placement: 'beside' | 'sheet' | 'center'
  phase: 'open' | 'closing'
  animated: boolean
  /** Screen point (relative to the origin frame) the card unfolds from. */
  origin?: { x: number; y: number } | null
  getOriginFrame?: () => HTMLElement | null
  onClose: () => void
  frame?: 'parent' | 'viewport'
  /** Several connections on one day (records calendar): previous / next. */
  pager?: CapsuleRecordPager
  /** The milestone this connection's keepsake capsule marks (hours), if it has one (capsule-moments.ts). */
  keepsakeHours?: number
}) {
  const titleId = useId()
  const reduced = useReducedMotion()
  const { ref: stageRef, handlers: tiltHandlers } = useCapsuleCardTilt<HTMLDivElement>(reduced)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onClose)
  const phaseRef = useRef(phase)
  useLayoutEffect(() => {
    onCloseRef.current = onClose
    phaseRef.current = phase
  })

  // Show as a modal over the frame's rect; follow the frame when it moves or resizes.
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const frameElement = frame === 'parent' ? dialog.parentElement : null
    const place = () => {
      if (!frameElement) {
        Object.assign(dialog.style, { left: '0px', top: '0px', width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT })
        return
      }
      // The frame's screen rect in CSS px (÷ the wide-window zoom, app-zoom.ts).
      const zoom = appZoom()
      const rect = frameElement.getBoundingClientRect()
      Object.assign(dialog.style, {
        left: `${rect.left / zoom}px`,
        top: `${rect.top / zoom}px`,
        width: `${rect.width / zoom}px`,
        height: `${rect.height / zoom}px`,
      })
    }
    place()
    const observer = frameElement && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(place) : null
    if (frameElement) observer?.observe(frameElement)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      if (dialog.open) dialog.close()
    }
  }, [frame])

  // Open: modal, focus on 닫기. Closing: out of the modal state now (not after the fold), still drawn where it was while
  // it fades (capsule-record-card.css keeps it painted, without taking the pointer).
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (phase === 'open') {
      dialog.style.removeProperty('translate')
      if (!dialog.open) {
        dialog.showModal()
        closeButtonRef.current?.focus({ preventScroll: true })
      } else if (!dialog.contains(document.activeElement)) closeButtonRef.current?.focus({ preventScroll: true })
      return
    }
    if (!dialog.open) return
    const before = dialog.getBoundingClientRect()
    dialog.close()
    // Out of the top layer a transformed or filtered ancestor may place a fixed box elsewhere: keep it where it was.
    const after = dialog.getBoundingClientRect()
    const zoom = appZoom()
    if (before.left !== after.left || before.top !== after.top) dialog.style.translate = `${(before.left - after.left) / zoom}px ${(before.top - after.top) / zoom}px`
  }, [phase])

  // Esc on keydown (focus anywhere in the dialog, or on the page behind while it is open): closes through the parent.
  useEffect(() => {
    if (phase !== 'open') return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      // Handled here: the browser does not also run its own close request (which may skip `cancel`).
      event.preventDefault()
      onCloseRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase])

  // The card comes out of the light: measure where it rests and start from the opened capsule.
  useLayoutEffect(() => {
    const element = cardRef.current
    if (!element || phase !== 'open') return
    const originFrame = getOriginFrame?.()
    if (!origin || !originFrame) {
      element.style.removeProperty('--from-x')
      element.style.removeProperty('--from-y')
      return
    }
    // `origin` is in the frame's CSS px; the rects are on screen (÷ the wide-window zoom, app-zoom.ts).
    const zoom = appZoom()
    const cardRect = element.getBoundingClientRect()
    const frameRect = originFrame.getBoundingClientRect()
    element.style.setProperty('--from-x', `${origin.x + (frameRect.left - cardRect.left - cardRect.width / 2) / zoom}px`)
    element.style.setProperty('--from-y', `${origin.y + (frameRect.top - cardRect.top - cardRect.height / 2) / zoom}px`)
  }, [origin, phase, getOriginFrame])

  // Another connection of the same day: keep focus inside on 닫기.
  useEffect(() => {
    if (phase === 'open' && !cardRef.current?.contains(document.activeElement)) closeButtonRef.current?.focus({ preventScroll: true })
  }, [capsule.id, phase])

  // The mate's colours in this connection's time band (the same tint as its capsules in the pile).
  const theme = capsuleBandTheme(
    capsuleJarTheme(mateId, mateName),
    capsuleBand(capsule),
  )
  const themeStyle = {
    '--jar-glow': theme.glow,
    '--jar-light': theme.lightHalf,
    '--jar-light-shade': theme.lightHalfShade,
    '--jar-tint': theme.tintHalf,
    '--jar-tint-shade': theme.tintHalfShade,
  } as CSSProperties

  return (
    <dialog
      ref={dialogRef}
      className="capsule-jar-card-layer"
      data-phase={phase}
      data-placement={placement}
      data-animated={animated ? 'true' : 'false'}
      data-keepsake={keepsakeHours ? 'true' : undefined}
      aria-labelledby={titleId}
      // Folding away: the page behind takes clicks and focus again (also under the card itself).
      inert={phase === 'closing'}
      style={themeStyle}
      onCancel={(event) => {
        // The browser's close request (Esc not taken on keydown, a back gesture): close through the parent, never the
        // browser's own close.
        event.preventDefault()
        onClose()
      }}
      onClose={(event) => {
        // Closed by the browser anyway (a close request it would not let be cancelled): tell the parent. The event comes
        // a task later: a dialog shown again since (opened again, a remount) is left alone.
        if (phaseRef.current === 'open' && !event.currentTarget.open) onCloseRef.current()
      }}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div ref={cardRef} className="capsule-jar-card">
        <div
          ref={stageRef}
          className="capsule-card-stage record-holo-stage"
          style={
            {
              '--capsule-foil-gradient': capsulePaletteFoilGradient,
              '--capsule-foil-hover-opacity': capsulePaletteFoil.darkOpacity,
              '--capsule-glitter-hover-opacity': capsulePaletteFoil.glitterOpacity,
              '--capsule-glare-hover-opacity': capsulePaletteFoil.glareOpacity,
              '--record-holo-foil-scale': `${capsuleFoil.scale * 100}%`,
            } as CSSProperties
          }
          {...tiltHandlers}
        >
          <div className="record-holo-flip">
            <article className="capsule-share-card record-holo-card">
              <div className="share-portrait record-holo-emblem" aria-hidden="true">
                <span className="record-holo-watermark" style={{ maskImage: `url("${capsuleLogo.glyph.color}")` }} />
                <img className="record-holo-logo" src={capsuleLogo.horizontal.white} alt="" draggable={false} />
                <span className="record-holo-capsule">
                  <span className="record-holo-capsule-core" />
                </span>
                {keepsakeHours ? <p className="record-holo-keepsake">{keepsakeTitle(keepsakeHours)}</p> : null}
              </div>
              <div className="capsule-card-header record-holo-head">
                <p className="record-holo-title">{`${mateName}${withParticle(mateName)}의 캡슐`}</p>
                <h3 id={titleId} className="record-holo-date">
                  {formatCapsuleDate(capsule.startedAt)}
                </h3>
              </div>
              {pager && pager.count > 1 && (
                <div className="capsule-jar-card-pager">
                  <button type="button" onClick={pager.onPrevious} disabled={pager.index === 0} aria-label="이날의 이전 연결">
                    <Icon name="chevron" size={14} style={{ transform: 'rotate(180deg)' }} />
                  </button>
                  <span aria-live="polite">{`이날의 연결 ${pager.index + 1} / ${pager.count}`}</span>
                  <button type="button" onClick={pager.onNext} disabled={pager.index >= pager.count - 1} aria-label="이날의 다음 연결">
                    <Icon name="chevron" size={14} />
                  </button>
                </div>
              )}
              <dl className="record-holo-stats">
                <div>
                  <dt>시간</dt>
                  <dd>
                    {/* The time band shows only as the capsules' tint: a small dot of that colour, no word. */}
                    <span className="record-holo-band" aria-hidden="true" />
                    {formatCapsuleClockRange(capsule)}
                  </dd>
                </div>
                <div>
                  <dt>함께한 시간</dt>
                  <dd>{duration(capsule.durationSeconds)}</dd>
                </div>
                <div>
                  <dt>캡슐</dt>
                  <dd>{`${capsulesForConnection(capsule.durationSeconds)}개`}</dd>
                </div>
              </dl>
              {capsule.line && <CardLine line={capsule.line} handwriting={mateHandwriting(mateId)} />}
              <div className="record-holo-actions">
                {capsule.connectionId && (
                  <Link to={`/connections/${capsule.connectionId}`} className="capsule-jar-card-link">
                    연결 기록 보기
                  </Link>
                )}
                <button ref={closeButtonRef} type="button" className="capsule-jar-card-close" onClick={onClose}>
                  닫기
                </button>
              </div>
              <span className="capsule-card-effects" aria-hidden="true">
                <span className="capsule-card-foil" />
                <span className="capsule-card-glitter" />
                <span className="capsule-card-glare" />
                <span className="capsule-card-sweep" />
              </span>
              {/* The light the card comes out of (fades as the card turns in). */}
              <span className="record-holo-flash" aria-hidden="true" />
            </article>
          </div>
        </div>
      </div>
    </dialog>
  )
}
