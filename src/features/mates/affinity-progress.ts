import type { StudySettlement } from '../../shared/api/types.ts'
import { durationInMinutes } from '../../shared/lib/format.ts'

function clampUnit(value: number): number {
  return Math.max(0, Math.min(1, value))
}

/**
 * Resolves a server-provided affinity stage progress ratio in [0, 1].
 * Returns null when the server does not provide a progress ratio or both stage accumulated/target seconds.
 */
export function resolveStageProgress(relation?: Pick<StudySettlement, 'stageProgress' | 'stageSeconds' | 'stageTargetSeconds'>): number | null {
  if (!relation) return null
  if (typeof relation.stageProgress === 'number' && Number.isFinite(relation.stageProgress)) {
    return clampUnit(relation.stageProgress)
  }
  if (
    typeof relation.stageSeconds === 'number' &&
    Number.isFinite(relation.stageSeconds) &&
    typeof relation.stageTargetSeconds === 'number' &&
    Number.isFinite(relation.stageTargetSeconds) &&
    relation.stageTargetSeconds > 0
  ) {
    return clampUnit(relation.stageSeconds / relation.stageTargetSeconds)
  }
  return null
}

/**
 * The one percent of a stage's progress every screen shows (call card, 내 메이트, connection record bar): rounded down,
 * and never 100 before the stage is complete — 99.6% reads 99%, not a finished stage with time still left. `complete`
 * is the screen's own knowledge that the stage is done (a held call, or the server's progress at 1).
 */
export function affinityPercent(ratio: number, complete = false): number {
  if (complete) return 100
  const unit = Number.isFinite(ratio) ? clampUnit(ratio) : 0
  return Math.min(99, Math.floor(unit * 100))
}

/** The time left to the next stage, in minutes (hours from 60): 5400 s → 「1시간 30분」; under a minute → 「1분 미만」, never 「0분」. */
export function nextStageLeft(seconds: number): string {
  return seconds < 60 ? '1분 미만' : durationInMinutes(seconds)
}

/** 「친한 친구까지 1시간 30분 남음」: the one wording for the time left (the stage's name when known, else 「다음 단계까지」). */
export function nextStageLeftCaption(nextStageName: string | null | undefined, seconds: number): string {
  const name = nextStageName?.trim()
  return `${name ? `${name}까지` : '다음 단계까지'} ${nextStageLeft(seconds)} 남음`
}

/**
 * The next-stage remaining time caption shared by the call card, the connection record and the 내 메이트 page
 * (`nextStageLeftCaption`). Returns null when nextLevelSeconds is absent or not positive.
 */
export function formatNextStageCaption(relation: Pick<StudySettlement, 'nextStageName' | 'nextLevelSeconds'> | undefined): string | null {
  const nextSeconds = relation?.nextLevelSeconds
  if (typeof nextSeconds !== 'number' || !Number.isFinite(nextSeconds) || nextSeconds <= 0) return null
  return nextStageLeftCaption(relation?.nextStageName, nextSeconds)
}

/** What the my-mates page shows of the affinity: the only progress on that page. */
export type AffinityProgressView = {
  stage: number
  stageName: string
  /** 0…1 inside the current stage, when known. */
  progress: number | null
  /** E.g. "친구까지 3시간 25분 남음", or null when the server sends no remaining time. */
  nextCaption: string | null
  nextStageName: string | null
  /** The highest stage is reached. */
  isLast: boolean
}

/**
 * Builds the affinity progress from the relation (server fields, or the development sample). What the next stage opens
 * is not repeated here: the expression collection's locked slots already say at which stage they open (2026-11-26).
 */
export function affinityProgressView(
  relation: Partial<StudySettlement> & { stage: number; stageName: string },
  stageCount: number,
): AffinityProgressView {
  const nextStageName = relation.nextStageName?.trim() || null
  return {
    stage: relation.stage,
    stageName: relation.stageName,
    progress: resolveStageProgress(relation),
    nextCaption: formatNextStageCaption(relation),
    nextStageName,
    isLast: relation.stage >= stageCount,
  }
}
