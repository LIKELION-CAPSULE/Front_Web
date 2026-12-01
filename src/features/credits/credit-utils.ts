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

/** What ran short on a call: the voice only (text still comes), 고급 대화 only (the server refuses), or both. */
export type CallCreditShortage = 'voice' | 'advanced' | 'both'

/**
 * What the call screen's short-credits notice is about: only what this call actually spends can run short — 메이트 음성
 * when it is really on (`mateVoiceOn`: the server default alone does not speak) and 고급 대화. The free basic chat with
 * the voice off never warns. The server's rules (28 `음성`): 고급 needs 30 (below it, 409 `CREDIT_INSUFFICIENT`, even with
 * the voice on); a voice turn needs 20 (50 with 고급) — below it no error, the reply just comes as text.
 * So with both on: under 30 both fail; from 30 to 49 only the voice does.
 */
export function callCreditsShortage({ voiceOn, advanced, balance }: { voiceOn: boolean; advanced: boolean; balance: number | null }): CallCreditShortage | null {
  if (balance === null || (!voiceOn && !advanced)) return null
  const advancedShort = advanced && balance < CREDIT_PRICING.advanced
  const voiceShort = voiceOn && balance < (advanced ? CREDIT_PRICING.voiceAndAdvanced : CREDIT_PRICING.voice)
  if (advancedShort) return voiceOn ? 'both' : 'advanced'
  return voiceShort ? 'voice' : null
}

/** Whether the call screen's short-credits notice shows (`callCreditsShortage`). */
export function callCreditsShort(input: { voiceOn: boolean; advanced: boolean; balance: number | null }): boolean {
  return callCreditsShortage(input) !== null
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

/**
 * Seconds until the attendance credit left goes (33 `attendanceExpiresAt`: the soonest of what is left — from 00:00 to
 * 05:00 yesterday's and today's parts can both be there); null when there is none to count down (0 credits or no expiry).
 */
export function attendanceRemainingSeconds(attendance: number, expiresAt: number | null, now: number): number | null {
  if (!(attendance > 0) || expiresAt === null) return null
  return Math.max(0, (expiresAt - now) / 1000)
}

const seoulClock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** When the attendance credit goes, said in Seoul time as no fixed rule: `attendanceExpiresAt` is the server's. */
export const ATTENDANCE_EXPIRY_FALLBACK = '받은 다음 날 사라져요'

/**
 * 「오늘 오전 5시에 사라져요」 from the server's `attendanceExpiresAt` (Seoul time), so a policy change on the server needs
 * no change here: 오늘 · 내일 · `M월 D일`, then 오전/오후 h시(m분), 자정 for 00:00. Without a time, the fallback.
 */
export function attendanceExpiryText(expiresAt: number | null, now: number): string {
  if (expiresAt === null || !Number.isFinite(expiresAt)) return ATTENDANCE_EXPIRY_FALLBACK
  const [hour, minute] = seoulClock.format(expiresAt).split(':').map(Number) as [number, number]
  const day = dayKey(expiresAt)
  const today = dayKey(now)
  const tomorrow = dayKey(Date.parse(`${today}T12:00:00+09:00`) + 86_400_000)
  const when = day === today ? '오늘' : day === tomorrow ? '내일' : `${Number(day.slice(5, 7))}월 ${Number(day.slice(8, 10))}일`
  const time = hour === 0 && minute === 0
    ? '자정'
    : `${hour < 12 ? '오전' : '오후'} ${hour % 12 || 12}시${minute ? ` ${minute}분` : ''}`
  return `${when} ${time}에 사라져요`
}
