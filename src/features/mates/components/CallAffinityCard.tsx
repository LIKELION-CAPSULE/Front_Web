import type { CSSProperties } from 'react'
import { Icon } from '@/shared/ui/Icon'
import { affinityStageLabel } from '../affinity-stages'
import type { LiveAffinity } from '../call-affinity-live'

/** 「1분 안」: a time left under a minute still reads as a time, not 「0분」. */
function leftCaption(nextName: string | null, leftSeconds: number, formatDuration: (seconds: number) => string) {
  const target = nextName ? `${nextName}까지` : '다음 단계까지'
  return leftSeconds < 60 ? `${target} 1분 미만 남음` : `${target} ${formatDuration(leftSeconds)} 남음`
}

/**
 * The 친밀도 card on the call stage, top left (user decision 2026-12-01; it replaced the titlebar's small chip):
 * 「3단계 · 친구」, a gauge, 「다음 단계까지 85%」 and 「친한 친구까지 1시간 30분 남음」 — the same numbers and wording as the
 * 내 메이트 card (affinity-roadmap.ts), moving with the call (call-affinity-live.ts). At the end of a stage the gauge
 * holds at 100% until the server confirms the stage (`view.held`); at the last stage it says 「최고 단계」 instead of a gauge.
 * `leveled`: the stage just went up (a short emphasis; none under reduced motion, the stylesheet keeps it still).
 * The gauge moves by a transform with a one-second transition, so a per-second update looks continuous.
 */
export function CallAffinityCard({ view, stageName, nextStageName, formatDuration, leveled = false, tour }: {
  view: LiveAffinity
  stageName: string
  nextStageName: string | null
  formatDuration: (seconds: number) => string
  leveled?: boolean
  tour?: string
}) {
  const percent = view.ratio === null ? null : view.held ? 100 : Math.min(99, Math.floor(view.ratio * 100))
  return (
    <section className="connection-affinity-card" aria-label="친밀도" data-leveled={leveled || undefined} data-top={view.top || undefined} data-tour={tour}>
      <p className="connection-affinity-head">
        <Icon name="heart" size={13} />
        <span className="connection-affinity-stage">{affinityStageLabel(view.stage, stageName)}</span>
      </p>
      {view.top ? (
        <p className="connection-affinity-line connection-affinity-top">최고 단계 · 가장 가까운 사이</p>
      ) : percent !== null && (
        <>
          <div
            className="connection-affinity-gauge"
            role="progressbar"
            aria-label="다음 단계까지"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            data-held={view.held || undefined}
          >
            <span className="connection-affinity-fill" style={{ '--fill': view.ratio ?? 0 } as CSSProperties} />
          </div>
          <p className="connection-affinity-line">다음 단계까지 <span className="connection-affinity-percent">{percent}%</span></p>
          {view.held ? (
            <p className="connection-affinity-line connection-affinity-left">곧 단계가 올라요</p>
          ) : view.leftSeconds !== null && (
            <p className="connection-affinity-line connection-affinity-left">{leftCaption(nextStageName, view.leftSeconds, formatDuration)}</p>
          )}
        </>
      )}
    </section>
  )
}
