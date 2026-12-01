import { AFFINITY_STAGES } from './affinity-stages.ts'
import { affinityRoadmap } from './affinity-roadmap.ts'

/*
 * The call stage's 친밀도 card moves while the call goes on (user decision 2026-12-01). Affinity only rises with time, so
 * the card starts from what the server last settled and adds the time this connection has earned since.
 *
 * What comes from where (docs/BACKEND_API.md 4.7, checked 2026-12-01):
 * - Start: 37 `relation` (the settled value: stage, `nextStageSeconds` = seconds left to the next stage, `stageProgress`).
 *   The connection in progress is not in it (the real settlement is 22), so the connection's whole time is added once.
 * - Earned: this connection's `connectedSeconds` (the whole running time, camera or not; what 21 heartbeat sends). Since
 *   2026-12-01 (#346 · #347) the server counts affinity by it, the same as 22 and the 21 `stageUp` preview:
 *   「인정 시간 = min(이번 connectedSeconds, 오늘 남은 한도)」. A call with the camera off therefore moves the card too
 *   (it used to be `presentSeconds`: camera on and a face seen). Away and a hidden tab count as well.
 * - Not known to the browser: the server's daily limit (2 hours of credited time a day) and its halving on a day with
 *   no conversation turn (both written as recommended values). The card can run ahead of the server then; that is why it
 *   NEVER raises the stage by itself: at the end of the stage it holds at 100% until 21 `stageUp` (or a remembered
 *   stage) says it was reached, and a stage the server reached earlier than this estimate is taken at once.
 */

export type LiveAffinityStart = {
  /** The settled stage (37 `relation.stage`). */
  stage: number
  /** Seconds left to the next stage (37 `nextStageSeconds`). */
  nextLevelSeconds?: number | null
  /** 0–1 inside the stage (37 `stageProgress` ÷ 100). */
  stageProgress?: number | null
}

export type LiveAffinity = {
  stage: number
  /** The last stage: no gauge, 「최고 단계」. */
  top: boolean
  /** 0–1 inside the stage; null when the start sent nothing to count from (the card shows the stage only). */
  ratio: number | null
  /** Seconds left to the next stage; null when unknown (or at the top). */
  leftSeconds: number | null
  /** The estimate reached the end of the stage and waits for the server's stage-up (held at 100%). */
  held: boolean
}

const TOP = AFFINITY_STAGES.length
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const unit = (value: number) => Math.min(1, Math.max(0, value))

/** A stage's whole length by the table (beta PRD), for the stages after the one the call started in. */
export function tableStageSeconds(stage: number): number | null {
  const here = AFFINITY_STAGES.find((item) => item.stage === stage)
  const next = AFFINITY_STAGES.find((item) => item.stage === stage + 1)
  return here && next ? (next.hours - here.hours) * 3600 : null
}

/**
 * `earnedSeconds`: this connection's connectedSeconds. `confirmedStage`: the stage the server confirmed for this call
 * (16 `relation`, raised by 21 `stageUp`, or remembered across a reload): never below `start.stage`.
 */
export function liveAffinity({ start, earnedSeconds, confirmedStage }: {
  start: LiveAffinityStart
  earnedSeconds: number
  confirmedStage?: number | null
}): LiveAffinity {
  const startStage = Math.min(TOP, Math.max(1, Math.round(start.stage)))
  const confirmed = Math.min(TOP, Math.max(startStage, finite(confirmedStage) ? Math.round(confirmedStage) : startStage))
  const earned = finite(earnedSeconds) ? Math.max(0, earnedSeconds) : 0
  const topResult = (): LiveAffinity => ({ stage: TOP, top: true, ratio: 1, leftSeconds: null, held: false })
  if (confirmed >= TOP && startStage >= TOP) return topResult()

  const first = affinityRoadmap({
    stage: startStage, stageName: '', nextLevelSeconds: start.nextLevelSeconds, stageProgress: start.stageProgress,
  }).progress
  const firstLeft = first?.leftSeconds ?? null
  // Nothing to count from: the stage alone (a stage the server reached meanwhile starts empty).
  if (firstLeft === null) {
    return confirmed >= TOP ? topResult() : { stage: confirmed, top: false, ratio: confirmed > startStage ? 0 : (first?.ratio ?? null), leftSeconds: null, held: false }
  }

  let stage = startStage
  let remaining = earned
  let span = first?.spanSeconds ?? null
  let left = firstLeft
  let ratioFromRate = first?.ratio ?? 0
  for (;;) {
    if (remaining >= left) {
      if (confirmed > stage) {
        // The server confirmed this stage: carry what is left of the time into the next one (the table's length).
        remaining -= left
        stage += 1
        if (stage >= TOP) return topResult()
        span = tableStageSeconds(stage)
        left = span ?? Number.POSITIVE_INFINITY
        ratioFromRate = 0
        continue
      }
      return { stage, top: false, ratio: 1, leftSeconds: 0, held: true }
    }
    const liveLeft = left - remaining
    const ratio = span !== null && Number.isFinite(span) && span > 0
      ? unit((span - liveLeft) / span)
      : unit(ratioFromRate + (remaining * (1 - ratioFromRate)) / left) // the start's own rate when no length is known
    // The server is ahead of this estimate (a stage reached with time to spare here): it starts that stage empty.
    if (confirmed > stage) {
      const reached = tableStageSeconds(confirmed)
      return confirmed >= TOP ? topResult() : { stage: confirmed, top: false, ratio: 0, leftSeconds: reached, held: false }
    }
    return { stage, top: false, ratio, leftSeconds: Number.isFinite(liveLeft) ? liveLeft : null, held: false }
  }
}

/** The settled relation as the app holds it after the adapter (adapters.ts `settlement`): seconds left, progress 0–1. */
export type SettledRelation = { stage?: number | null; nextLevelSeconds?: number | null; stageProgress?: number | null }

/**
 * What the card counts from. 37 (`relation`) is the value settled at the end of the last connection, and it is only trusted when it
 * is the same stage this connection started in (16 `relation`; a resume has none, then 37 is taken as it is): another
 * stage means 37 is older or newer than the call, and nothing is guessed (null: the stage alone).
 * A mate with no 37 entry yet (never connected: the server has no relation to list) is at the very start of stage 1.
 * `loaded`: 37 has been read; until then the stage alone shows.
 */
export function affinityStart({ settled, callStartStage, loaded }: {
  settled: SettledRelation | null | undefined
  callStartStage: number | null | undefined
  loaded: boolean
}): LiveAffinityStart | null {
  if (!loaded) return null
  if (!settled || !finite(settled.stage)) {
    // No relation listed: a first connection starts at the beginning of stage 1 (nothing earned yet).
    return !callStartStage || callStartStage === 1 ? { stage: 1, nextLevelSeconds: tableStageSeconds(1), stageProgress: 0 } : null
  }
  if (finite(callStartStage) && callStartStage >= 1 && Math.round(callStartStage) !== Math.round(settled.stage)) return null
  return {
    stage: settled.stage,
    nextLevelSeconds: finite(settled.nextLevelSeconds) ? settled.nextLevelSeconds : null,
    stageProgress: finite(settled.stageProgress) ? unit(settled.stageProgress) : null,
  }
}

/**
 * The call's 친밀도 card, or null for none: counted from `base` (`affinityStart`) with the stage the call confirmed
 * (`relation`). A first connection resumed in a new tab (17 has no `relation`, 37 lists no relation yet, nothing
 * remembered) has no confirmed stage, but `affinityStart` still gives the start of stage 1: the card shows from it
 * instead of vanishing for the whole call. Neither: no card.
 */
export function callAffinityView({ connected, relation, base, earnedSeconds }: {
  connected: boolean
  relation: { stage: number } | null
  base: LiveAffinityStart | null
  earnedSeconds: number
}): LiveAffinity | null {
  if (!connected) return null
  const start = base ?? (relation ? { stage: relation.stage } : null)
  return start ? liveAffinity({ start, earnedSeconds, confirmedStage: relation?.stage }) : null
}
