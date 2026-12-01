import { nextStageLeftCaption } from './affinity-progress.ts'

/**
 * What a screen reader says for the 친밀도 gauge: 「85%, 친한 친구까지 1시간 30분 남음」 (a bare percent does not say what
 * it counts to; the card's narrow layout hides that line). At the end of a stage: 「85%, 곧 단계가 올라요」.
 */
export function affinityValueText(
  percent: number,
  view: { held: boolean; leftSeconds: number | null },
  nextName: string | null,
): string {
  if (view.held) return `${percent}%, 곧 단계가 올라요`
  return view.leftSeconds === null ? `${percent}%` : `${percent}%, ${nextStageLeftCaption(nextName, view.leftSeconds)}`
}
