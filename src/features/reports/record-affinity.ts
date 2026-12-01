import type { IntimacyView } from '../../shared/api/types.ts'
import { AFFINITY_STAGES, normalizeAffinityStage } from '../mates/affinity-stages.ts'
import { stageSpan } from '../mates/affinity-roadmap.ts'

/**
 * The affinity line of the connection record (22 · 23 `relation`), read once for both the line and its motion.
 *
 * What comes from where (checked against docs/BACKEND_API.md 22 · 23, 2026-12-01):
 * - The stage after the connection (`stageAfter`), its name (`stageName`, which may be missing: 서도현's was), the progress inside it
 *   (`stageProgress`, 0–100 integer) and the seconds left (`nextStageSeconds`) are the server's. A stage's name that is not
 *   sent is the front-end table's (affinity-stages.ts, PRD); the previous stage's name is the table's for `stageBefore`
 *   (22 sends no `previousStageName`).
 * - The progress the connection STARTED from is not sent (16's relation carries only stage and name; 37 is the state at the
 *   time it was read, and gone after a reload). It follows from 22 alone: `creditedSeconds` is the time this connection added, so the
 *   stage's done time at the start is `done now − credited`, over the stage's span (the table's, or the server's own
 *   figures: roadmap `stageSpan`). A stage-up carries over: the time that did not fit in the new stage was spent in the old one.
 *   Nothing to count from (no credited time, no span): no motion, the final value only.
 */

export type RecordAffinity = {
  /** The stage after the connection (1–5), null when the record sent none and its name is not on the table. */
  stage: number | null
  /** Its name: the server's, else the table's; null when the stage is unknown. */
  stageName: string | null
  /** The stage before, when this connection raised the stage. */
  previousStageName: string | null
  /**
   * The stage really went up between two stages (the second or later one reached): the stage-up card. The very first
   * stage is where a mate starts, never a stage-up (the first meeting opens EP.01 without one: `opensStage`).
   */
  levelUp: boolean
  /** The stage whose world this connection opened: the new stage on a stage-up, 1 on the first meeting; else null. */
  opensStage: number | null
  /** 0–1 inside the stage after: the server's, else worked out from the seconds left; null when neither is known. */
  progress: number | null
  /** Where the connection's own part of the bar started (in the stage before when it raised the stage); null when unknown. */
  startProgress: number | null
  /** The time this connection added, in seconds (0 when none or not sent). */
  creditedSeconds: number
}

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const unit = (value: number) => Math.min(1, Math.max(0, value))
const TOP = AFFINITY_STAGES.length

export function recordAffinity(relation: IntimacyView | null | undefined): RecordAffinity | null {
  if (!relation) return null
  const after = finite(relation.stageAfter) ? Math.round(relation.stageAfter) : null
  const before = finite(relation.stageBefore) ? Math.round(relation.stageBefore) : null
  const named = normalizeAffinityStage(after, relation.stageName)
  const stage = named?.stage ?? null
  const stageName = named?.stageName ?? null
  const rose = stage !== null && (relation.stageUp === true || (before !== null && stage > before))
  // Reaching stage 1 (from nothing: `stageBefore` 0 or missing with `stageUp`) is the first meeting, not a stage change
  // between two stages: no 「아는 사이 → 처음 만남」, the regular record with the world line instead.
  const levelUp = Boolean(rose && stage !== null && stage >= 2)
  const opensStage = rose && stage !== null ? stage : null
  const previous = levelUp && stage !== null
    ? AFFINITY_STAGES.find((item) => item.stage === (before !== null && before < stage ? before : stage - 1))
    : undefined
  const left = finite(relation.nextStageSeconds) && relation.nextStageSeconds >= 0 ? relation.nextStageSeconds : null
  const sent = finite(relation.stageProgress) ? unit(relation.stageProgress / 100) : null
  const credited = finite(relation.creditedSeconds) && relation.creditedSeconds > 0 ? relation.creditedSeconds : 0
  const top = stage !== null && stage >= TOP
  const span = stage === null || top ? null : stageSpan(stage, left, sent)
  // The end of the bar: the server's progress; else what the seconds left say of the stage's span; the last stage is full.
  const progress = top ? 1 : sent ?? (span !== null && left !== null ? unit(1 - left / span) : null)

  let startProgress: number | null = null
  if (stage !== null && !top && credited > 0 && progress !== null) {
    const doneNow = span !== null ? (left !== null ? span - left : progress * span) : null
    if (levelUp) {
      const old = AFFINITY_STAGES.find((item) => item.stage === (previous?.stage ?? stage - 1))
      const next = old ? AFFINITY_STAGES.find((item) => item.stage === old.stage + 1) : undefined
      const oldSpan = old && next ? (next.hours - old.hours) * 3600 : null
      // What did not fit in the new stage was spent in the old one.
      const carried = Math.max(0, credited - Math.max(0, doneNow ?? progress * (span ?? 0)))
      if (oldSpan !== null) startProgress = unit(1 - carried / oldSpan)
    } else if (span !== null && doneNow !== null) {
      startProgress = unit(Math.max(0, doneNow - credited) / span)
    }
  }
  return {
    stage,
    stageName,
    previousStageName: previous?.name ?? null,
    levelUp,
    opensStage,
    progress,
    startProgress,
    creditedSeconds: credited,
  }
}

/**
 * The stage whose world the record says «opened» (「새 세계관이 열렸어요」), or null. The server's `firstMeet` (22 · 23: the first
 * connection with this mate) opens the stage-1 world, EP.01 (50 `unlockStage` 1) — a first meeting is NOT a stage-up (no
 * rising card, no 「한 걸음 가까워졌어요」), only this line. A stage-up (`relation.stageUp`) opens the new stage's world, and
 * that one wins when both are sent; the first stage reached from nothing is still stage 1. No `firstMeet` (an older server),
 * false, or nothing risen: null, as before.
 */
export function recordOpensStage(affinity: RecordAffinity | null, firstMeet: boolean): number | null {
  return affinity?.opensStage ?? (firstMeet ? 1 : null)
}

/** What the bar does after a hang-up: from where, whether it fills the old stage first, and the 「+N%」 / 「+N분」 it shows. */
export type RecordAffinityMotion = {
  from: number
  /** The stage went up: the bar fills to 100%, then starts the new stage from 0. */
  passThrough: boolean
  /** 「+3%」, or 「+12분」 when the gain is under 1% (and always on a stage-up); null when there is nothing to say. */
  gain: string | null
}

/** The motion of the bar, or null when there is no start to count from (the final value shows at once). */
export function recordAffinityMotion(affinity: RecordAffinity | null): RecordAffinityMotion | null {
  if (!affinity || affinity.progress === null || affinity.startProgress === null) return null
  const minutes = Math.floor(affinity.creditedSeconds / 60)
  const minutesText = minutes >= 1 ? `+${minutes}분` : null
  if (affinity.levelUp) return { from: affinity.startProgress, passThrough: true, gain: minutesText }
  // The real difference, not of the two rounded percents (19% → 20% for three minutes is not 「+1%」).
  const gained = Math.floor((affinity.progress - affinity.startProgress) * 100 + 1e-9)
  if (gained < 1 && minutes < 1 && affinity.progress <= affinity.startProgress) return null
  return { from: affinity.startProgress, passThrough: false, gain: gained >= 1 ? `+${gained}%` : minutesText }
}

/**
 * The stage pair of the dev-only 「친밀도 상승 카드 보기」 toggle on a record that did not rise: the record's own stage
 * as the new one when it is the second or later (its table neighbour before it), else the wireframe's 아는 사이 → 친구.
 * Never the record's first stage next to a borrowed later one (「아는 사이 → 처음 만남」, 2026-12-01 capture).
 */
export function previewStagePair(affinity: RecordAffinity | null): { previous: string; current: string; stage: number } {
  const stage = affinity?.stage ?? null
  if (stage !== null && stage >= 2 && affinity?.stageName) {
    const previous = AFFINITY_STAGES.find((item) => item.stage === stage - 1)
    if (previous) return { previous: previous.name, current: affinity.stageName, stage }
  }
  return { previous: '아는 사이', current: '친구', stage: 3 }
}
