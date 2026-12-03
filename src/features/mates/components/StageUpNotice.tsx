import { useEffect, useState } from 'react'
import { affinityStageLabel, normalizeAffinityStage } from '@/features/mates/affinity-stages'
import type { StageUp } from '@/shared/api/types'
import { FeedbackMessage } from '@/shared/ui/FeedbackMessage'
import { PixelImage } from '@/shared/ui/pixel/PixelFrame'

/** How long the notice stays (it also goes with its close button). */
const STAGE_UP_NOTICE_MS = 12_000

/**
 * 통화 중 친밀도 단계 상승 (21 heartbeat `stageUp`): one quiet card among the call's floating notices — the new stage
 * (「친밀도 3단계 · 친구」, the words every other screen uses; the titlebar chip moves to it at once). Shown once per stage.
 *
 * No world (2026-12-03, user decision): a world the stage opens is not announced during the call, and the call's
 * background, outfit and world chip stay as they started; the record after the call says 「새 세계관이 열렸어요」 and the
 * next call can be in it.
 *
 * `inLog` (the chat is open, 2026-11-28): the chat log carries the same news as its own line (`StageUpLine`), so the
 * card draws nothing — its timer still runs, so closing the chat a while later does not bring an old card back.
 */
export function StageUpNotice({ stageUp, inLog = false }: {
  stageUp: StageUp | null
  inLog?: boolean
}) {
  const stage = stageUp ? normalizeAffinityStage(stageUp.stage, stageUp.stageName) : null
  const [closed, setClosed] = useState<number | null>(null)
  const stageNumber = stage?.stage ?? null
  const open = stageNumber !== null && closed !== stageNumber
  useEffect(() => {
    if (!open || stageNumber === null) return
    const timer = window.setTimeout(() => setClosed(stageNumber), STAGE_UP_NOTICE_MS)
    return () => window.clearTimeout(timer)
  }, [open, stageNumber])
  if (!open || !stage || inLog) return null
  return (
    <div className="connection-notice-card connection-stage-up" data-stage={stage.stage}>
      <FeedbackMessage tone="success">
        <span className="connection-stage-up-copy">
          <strong>친밀도 {affinityStageLabel(stage.stage, stage.stageName)}</strong>
        </span>
      </FeedbackMessage>
      <button type="button" className="connection-stage-up-close" aria-label="알림 닫기" onClick={() => setClosed(stage.stage)}>
        닫기
      </button>
    </div>
  )
}

/**
 * The stage-up line in the call's chat log (P1 「픽셀 대화 기록」 + P2's system line, 2026-11-28): 「♡ 친밀도가
 * 올랐어요 · 3단계 친구」 in the affection pink on a round pill with the pixel heart. No world line (2026-12-03, see
 * `StageUpNotice`). Logged where the stage-up arrived (21 heartbeat `stageUp`); this browser's line, not the server's history.
 */
export function StageUpLine({ stage, stageName }: { stage: number; stageName: string }) {
  return (
    <p className="chat-log-stage-up">
      <span className="chat-log-stage-up-main">
        <PixelImage name="heart" scale={2} />
        <span>친밀도가 올랐어요 · <strong>{stage}단계 {stageName}</strong></span>
      </span>
    </p>
  )
}
