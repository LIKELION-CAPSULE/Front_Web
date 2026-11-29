import type { BetaCreditEntry } from './beta-types.ts'
import { dayKey } from '../../shared/lib/format.ts'

export const CREDIT_PRICING = {
  dailyAttendance: 1500,
  inviteReward: 1000,
  inviteMaxCount: 10,
  basicChat: 0,
  voice: 20,
  advanced: 30,
  voiceAndAdvanced: 50,
} as const

/**
 * Whether the call screen's 「크레딧이 부족해요」 notice shows: only what this call actually spends can run short — 메이트
 * 음성 when it is really on (`mateVoiceOn`: the server default alone does not speak) and 고급 대화. The free basic chat
 * with the voice off never warns.
 */
export function callCreditsShort({ voiceOn, advanced, balance }: { voiceOn: boolean; advanced: boolean; balance: number | null }): boolean {
  if (balance === null || (!voiceOn && !advanced)) return false
  return (voiceOn ? CREDIT_PRICING.voice : 0) + (advanced ? CREDIT_PRICING.advanced : 0) > balance
}

/**
 * Returns the remaining attendance credit ratio in [0, 1] against the daily cap (1,500).
 */
export function attendanceBarRatio(
  attendance: number,
  dailyMax: number = CREDIT_PRICING.dailyAttendance,
): number {
  if (!Number.isFinite(attendance) || !Number.isFinite(dailyMax) || dailyMax <= 0) return 0
  return Math.max(0, Math.min(1, attendance / dailyMax))
}

export interface CreditDateGroup {
  dateKey: string
  dateHeading: string
  entries: BetaCreditEntry[]
}

const seoulMonthDayFormatter = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'long',
  day: 'numeric',
})

/**
 * Groups credit ledger entries by calendar date (Asia/Seoul) while preserving entry order.
 */
export function groupCreditEntriesByDate(entries: readonly BetaCreditEntry[]): CreditDateGroup[] {
  const groups: CreditDateGroup[] = []
  for (const entry of entries) {
    const key = dayKey(entry.at)
    const last = groups.at(-1)
    if (last && last.dateKey === key) {
      last.entries.push(entry)
    } else {
      groups.push({
        dateKey: key,
        dateHeading: seoulMonthDayFormatter.format(entry.at),
        entries: [entry],
      })
    }
  }
  return groups
}

/** Seconds until today's attendance credit is gone; null when there is none to count down (0 credits or no expiry). */
export function attendanceRemainingSeconds(attendance: number, expiresAt: number | null, now: number): number | null {
  if (!(attendance > 0) || expiresAt === null) return null
  return Math.max(0, (expiresAt - now) / 1000)
}
