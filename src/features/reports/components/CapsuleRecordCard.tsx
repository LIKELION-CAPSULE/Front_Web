import { Fragment, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router'
import { capsuleLogo } from '@/shared/design/brand-logo'
import { Icon } from '@/shared/ui/Icon'
import { useReducedMotion } from '@/shared/lib/use-reduced-motion'
import { affinityPercent } from '@/features/mates/affinity-progress'
import { RecordClosingLine } from './RecordClosingLine'
import {
  CAPSULE_RECORD_COPY as COPY,
  recordEndedStamp,
  recordStageLine,
  recordTime,
  recordTimeText,
  type CapsuleRecordCardProps,
  type CapsuleRecordStats,
  type CapsuleRecordUnlock,
} from '../capsule-record'
import type { RecordAffinityMotion } from '../record-affinity'
import { RecordFloaters } from './RecordFloaters'
import '../capsule-record-card.css'
import '@/styles/pixel-font.css'

/**
 * The connection record (SCR-21), and its stage-up state (SCR-22): the mate on the left, fading into the page with
 * hearts and sparkles around them and their closing line centred below, and the glass result card on the right with
 * capsules and coins drifting between it and the screen's edge. One skeleton for both states (user decision 2026-11-29): the
 * header, the connection time large with two small chips (camera, dialogue), the affinity line and the actions. A
 * stage-up only turns the affinity line into the stage change (its one accent) with the world that opened under it.
 * The content rises in order (brand → header → time → affinity → actions) via `data-reveal` steps.
 */
export function CapsuleRecordCard(props: CapsuleRecordCardProps) {
  const { titleId, mateName, portrait, quote, levelUp } = props
  return (
    <CapsuleRecordLayout
      mate={
        <>
          <div className="capsule-record-mate-art">{portrait}</div>
          <MateDecor levelUp={levelUp} />
          {quote && (
            <figure className="capsule-record-quote" aria-label={`${mateName}의 마무리 한마디`} {...reveal(5)}>
              <RecordClosingLine name={mateName} line={quote} handwriting={props.quoteHandwriting} voice={props.quoteVoice} />
            </figure>
          )}
        </>
      }
    >
      <div className="capsule-record-stack">
        <RecordFloaters seed={props.floaterSeed ?? String(props.endedAt)} levelUp={levelUp} />
        <section
          className={levelUp ? 'capsule-record-card capsule-record-card--levelup connection-record-window' : 'capsule-record-card connection-record-window'}
          aria-labelledby={titleId}
        >
          <div className="capsule-record-brand-row" {...reveal(0)}>
            <span className="capsule-record-brand">
              <img src={capsuleLogo.symbol.color} width={22} height={21} alt="" />
              <span>CAPSULE · <time dateTime={new Date(props.endedAt).toISOString()}>{recordEndedStamp(props.endedAt)}</time></span>
            </span>
          </div>
          <RecordHeader {...props} />
          <RecordTime stats={props.stats} />
          {levelUp ? <LevelUpAffinity {...props} /> : <RecordAffinity {...props} />}
          {props.remembered && (
            <p className="capsule-record-remembered" {...reveal(4)}>
              <span>{COPY.remembered}</span> “{props.remembered}”
            </p>
          )}
          {props.notice && <div className="capsule-record-notice" {...reveal(4)}>{props.notice}</div>}
          <div className="capsule-record-actions" {...reveal(4)}>
            <Link to={props.homeTo} className="capsule-record-home">
              <Icon name="home" size={18} />
              {COPY.home}
            </Link>
            {props.reconnect && <div className="capsule-record-reconnect">{props.reconnect}</div>}
          </div>
        </section>
      </div>
    </CapsuleRecordLayout>
  )
}

/** The two-column frame, shared with the loading and error states. */
export function CapsuleRecordLayout({ mate, children }: { mate: ReactNode; children: ReactNode }) {
  return (
    <div className="capsule-record">
      <div className="capsule-record-mate">{mate}</div>
      <div className="capsule-record-result">{children}</div>
    </div>
  )
}

/** The title on the left, the mate (and the mode) on the right. */
function RecordHeader({ titleId, mateName, modeLabel, levelUp }: CapsuleRecordCardProps) {
  return (
    <header className="capsule-record-head" {...reveal(1)}>
      <h1 id={titleId} className="capsule-record-title">
        {levelUp ? COPY.levelUpTitle : COPY.title}
        {!levelUp && <Icon name="heart" size={24} className="capsule-record-title-heart" />}
      </h1>
      <p className="capsule-record-meta-mate">{modeLabel ? `${mateName} · ${modeLabel}` : mateName}</p>
    </header>
  )
}

/**
 * The connection time, the card's one real number, large (「5초 함께 있었어요」), and two small chips: the camera
 * (「카메라 23분 · 92%」 with a small ring, or 「카메라 꺼짐」) and the dialogue (「대화 4번」, 「조용히 함께」; none
 * when the server did not count it).
 */
function RecordTime({ stats }: { stats: CapsuleRecordStats }) {
  const time = recordTime(stats.connectionSeconds)
  const ratio = stats.togetherSeconds !== null && stats.connectionSeconds > 0
    ? Math.min(1, Math.max(0, stats.togetherSeconds / stats.connectionSeconds))
    : null
  return (
    <div className="capsule-record-time" {...reveal(2)}>
      <p className="capsule-record-hero">
        <span className="capsule-record-hero-value">
          {time.map(({ value, unit }, index) => (
            <Fragment key={unit}>
              {index > 0 && <small> </small>}
              {value}<small>{unit}</small>
            </Fragment>
          ))}
        </span>
        <span className="capsule-record-hero-text">{COPY.together}</span>
      </p>
      <ul className="capsule-record-chips">
        {stats.togetherSeconds === null || ratio === null ? (
          <li className="capsule-record-chip capsule-record-chip--off">
            <Icon name="videoOff" size={16} />
            {COPY.cameraOff}
          </li>
        ) : (
          <li className="capsule-record-chip">
            <MiniRing value={ratio} />
            {COPY.camera} {recordTimeText(stats.togetherSeconds)} · {Math.round(ratio * 100)}%
            <span className="sr-only"> ({COPY.togetherRing})</span>
          </li>
        )}
        {stats.dialogueCount !== undefined && (
          <li className="capsule-record-chip">
            <Icon name="chat" size={16} />
            {stats.dialogueCount > 0 ? COPY.dialogue(stats.dialogueCount) : COPY.dialogueNone}
          </li>
        )}
        {stats.tapCount !== undefined && stats.tapCount > 0 && (
          <li className="capsule-record-chip">
            <Icon name="heart" size={16} />
            {COPY.tap(stats.tapCount)}
          </li>
        )}
      </ul>
    </div>
  )
}

/** Regular record, one line: 친밀도 · the stage · its progress · time to the next stage (내 메이트 로드맵's wording). */
function RecordAffinity({ mateName, stage, nextStageCaption, stageProgress, unlock, progressMotion, revealBaseMs }: CapsuleRecordCardProps) {
  const stageLine = recordStageLine(stage)
  if (!stageLine && !nextStageCaption && stageProgress === undefined && !unlock) return null
  return (
    <section className="capsule-record-affinity" aria-label={COPY.affinity(mateName)} {...reveal(3)}>
      <h2 className="capsule-record-affinity-label">{COPY.affinityLabel}</h2>
      {stageLine && (
        <p className="capsule-record-stage-text">
          {stageLine.previous && (
            <>{stageLine.previous} <span aria-hidden="true">→</span><span className="sr-only">에서</span> </>
          )}
          {stageLine.current}
          <ProgressGain motion={progressMotion} baseMs={revealBaseMs} />
        </p>
      )}
      <StageProgress value={stageProgress} motion={progressMotion} baseMs={revealBaseMs} />
      {nextStageCaption && <p className="capsule-record-next">{nextStageCaption}</p>}
      {unlock && <UnlockRow unlock={unlock} />}
    </section>
  )
}

/**
 * Stage-up: the affinity line becomes 「친밀도 상승」 with the stage change large (아는 사이 → ♥ 친구, the card's one
 * accent), the progress to the next stage small under it, and the world that opened as one row that opens it.
 */
function LevelUpAffinity({ mateName, stage, nextStageCaption, stageProgress, unlock, progressMotion, revealBaseMs }: CapsuleRecordCardProps) {
  return (
    <section className="capsule-record-affinity capsule-record-affinity--levelup" aria-label={COPY.affinity(mateName)} {...reveal(3)}>
      <h2 className="capsule-record-affinity-label">
        <Icon name="sparkle" size={16} className="capsule-record-star" />
        {COPY.levelUpLabel}
      </h2>
      <div className="capsule-record-stage-change">
        <span className="sr-only">
          {stage.previous && `${stage.previous}에서 `}{stage.current}
        </span>
        {stage.previous && (
          <>
            <span className="capsule-record-stage capsule-record-stage--previous" aria-hidden="true">{stage.previous}</span>
            <span className="capsule-record-stage-arrow" aria-hidden="true"><Icon name="arrow" size={22} /></span>
          </>
        )}
        <span className="capsule-record-stage capsule-record-stage--current" aria-hidden="true">
          <Icon name="heart" size={18} fill="currentColor" />
          {stage.current}
        </span>
        <ProgressGain motion={progressMotion} baseMs={revealBaseMs} levelUp />
      </div>
      {(nextStageCaption || stageProgress !== undefined) && (
        <div className="capsule-record-levelup-next">
          <StageProgress value={stageProgress} motion={progressMotion} baseMs={revealBaseMs} levelUp />
          {nextStageCaption && <p className="capsule-record-next">{nextStageCaption}</p>}
        </div>
      )}
      {unlock && <UnlockRow unlock={unlock} />}
    </section>
  )
}

/** 「새 세계관이 열렸어요」 over 「EP.01 · 장소」 with the world's background as the thumbnail; a button that opens the world's window. */
function UnlockRow({ unlock }: { unlock: CapsuleRecordUnlock }) {
  const label = unlock.place ? `${unlock.episode} · ${unlock.place}` : unlock.episode
  const body = (
    <>
      <span className="capsule-record-unlock-thumb" style={{ '--world-hue': unlock.hue } as CSSProperties} aria-hidden="true">
        {unlock.imageUrl && <img src={unlock.imageUrl} alt="" loading="lazy" decoding="async" />}
      </span>
      <span className="capsule-record-unlock-text">
        <span className="capsule-record-unlock-caption">{unlock.caption}</span>
        <span className="capsule-record-unlock-line" title={label}>
          <span className="world-episode">{unlock.episode}</span>
          {unlock.place && ` · ${unlock.place}`}
        </span>
      </span>
    </>
  )
  if (!unlock.onOpen) return <div className="capsule-record-unlock">{body}</div>
  return (
    <button type="button" className="capsule-record-unlock" aria-haspopup="dialog" aria-label={`${unlock.caption} · ${label}`} onClick={unlock.onOpen}>
      {body}
      <Icon name="chevron" size={18} className="capsule-record-unlock-chevron" />
    </button>
  )
}

/** The 「+3%」 (or 「+12분」) this connection added, after the bar starts to move; nothing for a record opened later. */
function ProgressGain({ motion, baseMs = 120, levelUp = false }: { motion?: RecordAffinityMotion | null; baseMs?: number; levelUp?: boolean }) {
  if (!motion?.gain) return null
  const start = baseMs + (levelUp ? PROGRESS_TIMING.levelUpStart : PROGRESS_TIMING.start)
  return (
    <span className="capsule-record-gain" style={{ '--gain-delay': `${start}ms` } as CSSProperties}>
      {motion.gain}
      <span className="sr-only"> 올랐어요</span>
    </span>
  )
}

/** After the card's own reveal (ms past `revealBaseMs`): when the fill starts, how long a fill takes, the pause at a full bar. */
const PROGRESS_TIMING = { start: 700, levelUpStart: 520, fill: 650, hold: 140 } as const

/**
 * The bar to the next stage: a progressbar with the same percent every screen shows (affinityPercent), the caption beside
 * it says the time left. With `motion` (straight after a hang-up) it fills from where this connection started; on a
 * stage-up it fills the old stage to 100%, holds a beat while the new stage pops, and starts the new stage from 0.
 * Reduced motion and a record opened later: the final value at once. The progressbar always reports the final percent.
 */
function StageProgress({ value, motion, baseMs = 120, levelUp = false }: { value?: number; motion?: RecordAffinityMotion | null; baseMs?: number; levelUp?: boolean }) {
  const reduced = useReducedMotion()
  const play = Boolean(motion) && !reduced && value !== undefined
  const from = motion?.from
  const passThrough = motion?.passThrough
  const [shown, setShown] = useState<number | null>(null)
  const [instant, setInstant] = useState(false)
  useEffect(() => {
    if (!play || from === undefined || value === undefined) return
    const timers: number[] = []
    const later = (ms: number, run: () => void) => { timers.push(window.setTimeout(run, ms)) }
    const first = baseMs + (levelUp ? PROGRESS_TIMING.levelUpStart : PROGRESS_TIMING.start)
    later(0, () => setShown(from))
    if (passThrough) {
      later(first, () => setShown(1))
      const full = first + PROGRESS_TIMING.fill + PROGRESS_TIMING.hold
      later(full, () => { setInstant(true); setShown(0) })
      later(full + 60, () => { setInstant(false); setShown(value) })
    } else {
      later(first, () => setShown(value))
    }
    return () => { timers.forEach(clearTimeout); setShown(null); setInstant(false) }
  }, [play, from, passThrough, value, baseMs, levelUp])
  if (value === undefined) return null
  const percent = affinityPercent(value, value >= 1)
  // Playing: the start (before its first timer) is the connection's own starting point, never the final value early.
  const ratio = play ? shown ?? from ?? value : value
  const shownPercent = affinityPercent(ratio, ratio >= 1)
  return (
    <div
      className="capsule-record-progress"
      role="progressbar"
      aria-label="다음 단계까지"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-valuetext={`${percent}%`}
      data-instant={instant || undefined}
      data-moving={play || undefined}
      style={{ '--progress': `${shownPercent}%`, '--progress-fill': `${PROGRESS_TIMING.fill}ms` } as CSSProperties}
    >
      <span />
    </div>
  )
}

/** A small ring for the camera chip (the share of the connection the camera saw the user). */
function MiniRing({ value }: { value: number }) {
  const length = 2 * Math.PI * 7
  return (
    <svg className="capsule-record-mini-ring" viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
      <circle cx="9" cy="9" r="7" />
      <circle cx="9" cy="9" r="7" strokeDasharray={length} strokeDashoffset={length * (1 - value)} transform="rotate(-90 9 9)" />
    </svg>
  )
}

/** Hearts and sparkles around the mate (more of them on a stage-up). */
function MateDecor({ levelUp }: { levelUp: boolean }) {
  return (
    <div className="capsule-record-mate-decor" aria-hidden="true">
      <Heart className="capsule-record-heart capsule-record-heart--a" />
      <Heart className="capsule-record-heart capsule-record-heart--b" />
      <Sparkle className="capsule-record-spark capsule-record-spark--a" />
      <Sparkle className="capsule-record-spark capsule-record-spark--b" />
      <Sparkle className="capsule-record-spark capsule-record-spark--c" />
      {levelUp && (
        <>
          <Heart className="capsule-record-heart capsule-record-heart--c" />
          <Heart className="capsule-record-heart capsule-record-heart--d" />
          <Sparkle className="capsule-record-spark capsule-record-spark--d" />
        </>
      )}
    </div>
  )
}

function Heart({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="M12 20s-7-4.4-8.6-9A4.6 4.6 0 0 1 12 6.6 4.6 4.6 0 0 1 20.6 11C19 15.6 12 20 12 20z" />
    </svg>
  )
}

function Sparkle({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M12 1.5c.5 5.6 4.9 10 10.5 10.5-5.6.5-10 4.9-10.5 10.5C11.5 16.9 7.1 12.5 1.5 12 7.1 11.5 11.5 7.1 12 1.5z" />
    </svg>
  )
}

/** `data-reveal` with its order; the stylesheet turns the order into a delay. */
function reveal(step: number) {
  return { 'data-reveal': '', style: { '--reveal-step': step } as CSSProperties }
}
