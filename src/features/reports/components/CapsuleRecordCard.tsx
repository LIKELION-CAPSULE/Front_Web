import { Fragment, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Icon } from '@/shared/ui/Icon'
import { withParticle } from '@/shared/lib/korean'
import { durationParts, durationText } from '@/shared/lib/format'
import { useReducedMotion } from '@/shared/lib/use-reduced-motion'
import { affinityPercent, nextStageLeft } from '@/features/mates/affinity-progress'
import { RecordClosingLine } from './RecordClosingLine'
import {
  CAPSULE_RECORD_COPY as COPY,
  recordDateRange,
  type CapsuleRecordCardProps,
  type CapsuleRecordStats,
  type CapsuleRecordUnlock,
  type RecordTimelineSegment,
} from '../capsule-record'
import type { RecordAffinityMotion } from '../record-affinity'
import { RecordFloaters } from './RecordFloaters'
import '../capsule-record-card.css'
import '@/styles/pixel-font.css'

/**
 * The connection record (SCR-21), and its stage-up state (SCR-22): the mate on the left, fading into the page with
 * hearts and sparkles around them and their closing line centred below, and the glass result card on the right with
 * capsules and coins drifting between it and the screen's edge. One skeleton for both states (시안 A, 2026-12-03): the
 * mate's pixel name tag with 「과 함께한 N번째 캡슐」, the title and the date range, the connection time large beside a
 * label–value list (focus, dialogue, strokes; no chips), the connection's timeline when the API sends it, the affinity
 * line (stage badge, the stage's bar, 「이번 캡슐로 N분 쌓였어요 · 다음 단계까지 N분」) and the actions.
 * A stage-up only turns the affinity part into the stage change (its one accent) with the world that opened under it.
 * The content rises in order (eyebrow → header → time → affinity → actions) via `data-reveal` steps.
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
          <RecordEyebrow mateName={mateName} capsuleNumber={props.capsuleNumber} onSaveImage={props.onSaveImage} />
          <RecordHeader {...props} />
          <RecordTime stats={props.stats} />
          {props.timeline && <RecordTimeline segments={props.timeline} startedAt={props.startedAt} endedAt={props.endedAt} />}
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

/**
 * The mate's pixel name tag (the dialogue box's) and 「과 함께한 N번째 캡슐」 (「캡슐」 alone until the API counts them); the
 * save-image button at the end once it exists.
 */
function RecordEyebrow({ mateName, capsuleNumber, onSaveImage }: Pick<CapsuleRecordCardProps, 'mateName' | 'capsuleNumber' | 'onSaveImage'>) {
  const particle = withParticle(mateName, '과', '와').slice(mateName.length)
  return (
    <div className="capsule-record-eyebrow" {...reveal(0)}>
      <p className="capsule-record-eyebrow-text">
        <span className="capsule-record-nametag">{mateName}</span>
        <span>
          {particle} {COPY.togetherLead} {capsuleNumber ? <strong>{COPY.together(capsuleNumber)}</strong> : COPY.together()}
        </span>
      </p>
      {onSaveImage && (
        <button type="button" className="capsule-record-save" aria-label={COPY.saveImage} title={COPY.saveImage} onClick={onSaveImage}>
          <Icon name="download" size={17} />
        </button>
      )}
    </div>
  )
}

/** The title with its heart, and the date with the connection's start and end under it. */
function RecordHeader({ titleId, levelUp, startedAt, endedAt }: CapsuleRecordCardProps) {
  return (
    <header className="capsule-record-head" {...reveal(1)}>
      <h1 id={titleId} className="capsule-record-title">
        {levelUp ? COPY.levelUpTitle : COPY.title}
        {!levelUp && <Icon name="heart" size={22} className="capsule-record-title-heart" />}
      </h1>
      <p className="capsule-record-date">
        <time dateTime={new Date(endedAt).toISOString()}>{recordDateRange(startedAt, endedAt)}</time>
      </p>
    </header>
  )
}

/**
 * The connection time, the card's one large number under 「함께한 시간」, and beside it a label–value list: 집중 (the time
 * the camera saw the user, else 「카메라 꺼짐」), 대화 (「N번」, 「조용히 함께」; none when the server did not count it) and
 * 쓰다듬기 (none when there were none).
 */
function RecordTime({ stats }: { stats: CapsuleRecordStats }) {
  const time = durationParts(stats.connectionSeconds)
  return (
    <div className="capsule-record-time" {...reveal(2)}>
      <div className="capsule-record-hero">
        <p className="capsule-record-hero-label">{COPY.togetherTime}</p>
        <p className="capsule-record-hero-value">
          {time.map(({ value, unit }, index) => (
            <Fragment key={unit}>
              {index > 0 && ' '}
              {value}<small>{unit}</small>
            </Fragment>
          ))}
        </p>
      </div>
      <dl className="capsule-record-stats">
        <div className="capsule-record-stat">
          <dt><Icon name="focus" size={15} />{COPY.focus}</dt>
          {stats.togetherSeconds === null
            ? <dd className="capsule-record-stat-off">{COPY.cameraOff}</dd>
            : <dd className="capsule-record-stat-accent">{durationText(stats.togetherSeconds)}</dd>}
        </div>
        {stats.dialogueCount !== undefined && (
          <div className="capsule-record-stat">
            <dt><Icon name="chat" size={15} />{COPY.dialogue}</dt>
            <dd>{stats.dialogueCount > 0 ? COPY.dialogueCount(stats.dialogueCount) : COPY.dialogueNone}</dd>
          </div>
        )}
        {stats.tapCount !== undefined && stats.tapCount > 0 && (
          <div className="capsule-record-stat">
            <dt><Icon name="hand" size={15} />{COPY.tap}</dt>
            <dd>{COPY.tapCount(stats.tapCount)}</dd>
          </div>
        )}
      </dl>
    </div>
  )
}

const TIMELINE_KINDS = ['focus', 'away', 'cameraOff'] as const

/**
 * The connection's stretches in order on one bar (each as wide as its time), the start and end times at the ends and a
 * legend of the kinds it has in the middle. Nothing without stretches.
 */
function RecordTimeline({ segments, startedAt, endedAt }: { segments: readonly RecordTimelineSegment[]; startedAt?: number; endedAt: number }) {
  const shown = segments.filter((segment) => Number.isFinite(segment.seconds) && segment.seconds > 0)
  if (!shown.length) return null
  const kinds = TIMELINE_KINDS.filter((kind) => shown.some((segment) => segment.kind === kind))
  const [startClock, endClock] = timelineEnds(startedAt, endedAt)
  return (
    <figure className="capsule-record-timeline" aria-label={COPY.timeline} {...reveal(2)}>
      <div className="capsule-record-timeline-bar">
        {shown.map((segment, index) => (
          <span
            key={index}
            data-kind={segment.kind}
            style={{ flexGrow: segment.seconds }}
            title={`${COPY.timelineKinds[segment.kind]} ${durationText(segment.seconds)}`}
          />
        ))}
      </div>
      <figcaption className="capsule-record-timeline-foot">
        <span>{startClock}</span>
        <span className="capsule-record-timeline-legend">
          {kinds.map((kind) => (
            <span key={kind} data-kind={kind}><i aria-hidden="true" />{COPY.timelineKinds[kind]}</span>
          ))}
        </span>
        <span>{endClock}</span>
      </figcaption>
    </figure>
  )
}

/** 「1:06」 and 「1:58」 (Korea time) for the timeline's ends; the start only when it is known. */
function timelineEnds(startedAt: number | undefined, endedAt: number): [string, string] {
  const clock = (timestamp: number) => new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit', hour12: true })
    .formatToParts(timestamp).filter((part) => part.type === 'hour' || part.type === 'minute').map((part) => part.value).join(':')
  return [startedAt !== undefined && Number.isFinite(startedAt) ? clock(startedAt) : '', clock(endedAt)]
}

/**
 * Regular record: 「친밀도」 with the stage as a pink badge and 「→ 다음 단계 🔒」 at the end, the stage's bar (the one the
 * card always had: pink with a knob, filling from where this connection started after a hang-up), and 「이번 캡슐로 47분
 * 쌓였어요 · 다음 단계까지 43분」 under it.
 */
function RecordAffinity(props: CapsuleRecordCardProps) {
  const { mateName, stage, nextStageName, nextStageSeconds, stageProgress, gainSeconds, unlock, progressMotion, revealBaseMs } = props
  const gained = gainSeconds !== undefined && gainSeconds > 0 ? durationText(gainSeconds) : null
  const left = nextStageSeconds !== undefined && nextStageSeconds > 0 ? nextStageLeft(nextStageSeconds) : null
  if (!stage.current && stageProgress === undefined && !gained && !left && !unlock) return null
  return (
    <section className="capsule-record-affinity" aria-label={COPY.affinity(mateName)} {...reveal(3)}>
      <div className="capsule-record-affinity-head">
        <h2 className="capsule-record-affinity-label">{COPY.affinityLabel}</h2>
        {stage.current && <span className="capsule-record-stage-badge">{stage.current}</span>}
        {nextStageName && (
          <span className="capsule-record-next-stage">
            <Icon name="arrow" size={13} />
            <span className="sr-only">{COPY.nextStage} </span>
            {nextStageName}
            <Icon name="lock" size={12} />
          </span>
        )}
      </div>
      <StageProgress value={stageProgress} motion={progressMotion} baseMs={revealBaseMs} />
      {(gained || left) && (
        <p className="capsule-record-gauge-caption">
          {gained && <>{COPY.gained[0]}<strong>{gained}</strong>{COPY.gained[1]}</>}
          {gained && left && ' · '}
          {left && COPY.nextLeft(left)}
        </p>
      )}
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
