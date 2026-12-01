import type { ReactNode } from 'react'
import type { HandwritingId } from '../mates/handwriting.ts'
import type { RecordAffinityMotion } from './record-affinity.ts'

/** Every piece of connection-record copy in one place. */
export const CAPSULE_RECORD_COPY = {
  title: '오늘도 함께했어요',
  levelUpTitle: '우리, 조금 더 가까워졌어요!',
  /** Beside the connection time, the card's one large number: 「5초 함께 있었어요」. */
  together: '함께 있었어요',
  camera: '카메라',
  cameraOff: '카메라 꺼짐',
  togetherRing: '카메라로 함께한 비율',
  dialogue: (count: number) => `대화 ${count.toLocaleString('ko-KR')}번`,
  dialogueNone: '조용히 함께',
  /** Beside the dialogue chip: how many times the user stroked the mate in this call. */
  tap: (count: number) => `쓰다듬기 ${count.toLocaleString('ko-KR')}번`,
  affinityLabel: '친밀도',
  affinity: (name: string) => `${name} · 친밀도`,
  /** The stage-up's label in place of 「친밀도」: the card's one stage-up accent. */
  levelUpLabel: '친밀도 상승',
  remembered: '기억한 것',
  home: '홈으로',
} as const

export type CapsuleRecordStats = {
  /** Seconds the camera saw the user; null when the camera stayed off. */
  togetherSeconds: number | null
  connectionSeconds: number
  /** Absent when the server did not report it. */
  dialogueCount?: number
  /** Strokes in this call (this tab's own count: the server has none); absent or 0: no chip. */
  tapCount?: number
}

/**
 * The world a connection opened (mate-worlds.ts), as one row in the same visual language as the 내 메이트 world card: its
 * background as the thumbnail (a quiet tinted placeholder keyed by the episode until there is one), a small caption above
 * and 「EP.01 · 노을 진 방과 후 교실」 with the episode mark in the pixel font (the place is absent for a world with no
 * content yet: 「EP.01」 alone). `onOpen` opens that world's window.
 */
export type CapsuleRecordUnlock = {
  /** 「새 세계관이 열렸어요」 */
  caption: string
  /** 「EP.01」 */
  episode: string
  /** 「노을 진 방과 후 교실」; absent while the world is a placeholder. */
  place?: string
  imageUrl?: string
  /** Hue of the placeholder thumbnail (the same one the world card uses for the episode). */
  hue: number
  onOpen?: () => void
}

export type CapsuleRecordCardProps = {
  titleId: string
  mateName: string
  /** The mate art for the left column (the Live2D preview, with its own static fallback). */
  portrait: ReactNode
  /** The mate's closing line. */
  quote?: string
  /** The mate's handwriting font (handwriting.ts): the closing line is drawn in it. */
  quoteHandwriting?: HandwritingId
  /**
   * The closing line's pre-made voice (use-closing-line-audio.ts): `speaking` puts 「말하는 중」 on the box's name tag while it
   * sounds (the call screen's mark); `button` is a small play / stop button when the browser refused the automatic play.
   */
  quoteVoice?: { speaking: boolean; button?: { playing: boolean; onToggle: () => void } }
  /** "기본 모드" / "고급 모드". */
  modeLabel?: string
  endedAt: number
  /** Picks the pictures drifting beside the card (the connection id: the same record, the same set); else `endedAt`. */
  floaterSeed?: string
  stage: { previous?: string; current?: string }
  levelUp: boolean
  stats: CapsuleRecordStats
  nextStageCaption?: string
  /** Progress toward the next stage in [0, 1]. */
  stageProgress?: number
  /**
   * Straight after a hang-up only (a record opened later shows the final value): the bar fills from where this connection
   * started to `stageProgress`, with 「+N%」; on a stage-up it fills the old stage to 100% first. Absent: the final value at once.
   */
  progressMotion?: RecordAffinityMotion | null
  /** The card's reveal delay (ms) the motion starts after: 120, or 900 after a hang-up (the card scales in first). */
  revealBaseMs?: number
  /** What the mate remembered from this connection (P1; no API field yet). */
  remembered?: string
  unlock?: CapsuleRecordUnlock
  homeTo: string
  /** The reconnect control (keeps the existing connect flow, its loading and errors). */
  reconnect?: ReactNode
  /** Extra notice above the actions (e.g. credits ran out). */
  notice?: ReactNode
}

/**
 * The stage line of a regular record: 「아는 사이 → 친구」 only when the stage really changed, the current stage alone
 * otherwise (no previous stage, or the same one); null without a current stage.
 */
export function recordStageLine(stage: CapsuleRecordCardProps['stage']): { previous: string | null; current: string } | null {
  if (!stage.current) return null
  return { previous: stage.previous && stage.previous !== stage.current ? stage.previous : null, current: stage.current }
}

/**
 * A connection's time down to the second as number and unit pairs for the hero (「2분 54초」, 「1시간 5분 30초」; user
 * decision 2026-12-01, the same words as `duration`). A unit of 0 is left out; nothing at all reads 「0분」.
 */
export function recordTime(seconds: number): { value: string; unit: string }[] {
  const total = Math.floor(Number.isFinite(seconds) ? Math.max(0, seconds) : 0)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor(total / 60) % 60
  const rest = total % 60
  const parts = [
    { value: hours, unit: '시간' },
    { value: minutes, unit: '분' },
    { value: rest, unit: '초' },
  ]
    .filter((part) => part.value > 0)
    .map((part) => ({ value: String(part.value), unit: part.unit }))
  return parts.length ? parts : [{ value: '0', unit: '분' }]
}

export function recordTimeText(seconds: number) {
  return recordTime(seconds).map(({ value, unit }) => `${value}${unit}`).join(' ')
}

export function recordModeLabel(mode: string | undefined) {
  if (mode === 'BASIC') return '기본 모드'
  if (mode === 'ADVANCED') return '고급 모드'
  return undefined
}

/**
 * "2026. 11. 25. 00:47" in Korea time: when the connection ended, on the card's brand line (user decision 2026-11-29:
 * the date and the time once, instead of the date there and 「11. 25. 00:47 완료」 again under it).
 */
export function recordEndedStamp(timestamp: number) {
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(timestamp)
}
