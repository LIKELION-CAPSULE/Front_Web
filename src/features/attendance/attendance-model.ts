import {
  type AfterLastDay,
  type AttendanceCounting,
  AFTER_LAST_DAY,
  ATTENDANCE_COMPLETED_MESSAGE,
  ATTENDANCE_COUNTING,
  CYCLE_DAYS,
  DAILY_ATTENDANCE_CREDIT,
  DEFAULT_REWARDS,
  MILESTONE_DAYS,
} from './attendance-config.ts'

export type AttendanceReward = { day: number; credit: number; milestone: boolean }
export type AttendanceState = {
  /** Days filled in the line, 0 (before the first check-in: the start spot) to `cycleLength`. */
  cycleDay: number
  checkedToday: boolean
  /** Days in the line (`CYCLE_DAYS`, or the attendance API's `cycleLength`). */
  cycleLength: number
  /**
   * Every day of the line is filled and it does not start again (`AFTER_LAST_DAY` `'stop'`): nothing more to check in.
   * Also true on the last day itself once it is checked in.
   */
  completed: boolean
  /** Every day ever checked in, across cycles. */
  totalDays: number
  rewards: AttendanceReward[]
  /**
   * Credits the server already granted today that the button has not shown yet (attendance-service.ts, `credits`
   * source): the header chip holds them back on the home page until they land. 0 or absent otherwise.
   */
  pendingCredit?: number
  /** The business day (`YYYY-MM-DD`) that `pendingCredit` was granted for. */
  pendingDay?: string
}

/** The line as last checked in. Missing a day changes nothing: progress simply waits (days attended, not in a row). */
export type StoredAttendance = { cycleDay: number; lastCheckedOn: string | null; totalDays?: number }

/** Local calendar day as `YYYY-MM-DD`. */
export function dayKey(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function defaultRewards(): AttendanceReward[] {
  return DEFAULT_REWARDS.map((reward) => ({ ...reward }))
}

/** The state to show today. A filled line stays filled (`'stop'`), or starts over at day 1 the next day (`'restart'`). */
export function resolveAttendance(stored: StoredAttendance, today: string, rewards = defaultRewards(), after: AfterLastDay = AFTER_LAST_DAY): AttendanceState {
  const cycleLength = Math.max(1, rewards.length)
  const checkedToday = stored.lastCheckedOn === today
  const cycleDay = Math.min(cycleLength, Math.max(0, Math.trunc(stored.cycleDay) || 0))
  const totalDays = Math.max(cycleDay, Math.trunc(stored.totalDays ?? 0) || 0)
  const filled = cycleDay >= cycleLength
  const restart = filled && !checkedToday && after === 'restart'
  return { cycleDay: restart ? 0 : cycleDay, checkedToday, cycleLength, completed: filled && !restart, totalDays, rewards }
}

/** Records today's check-in; throws when there is nothing to check in (done today, or every day filled). */
export function applyCheckIn(stored: StoredAttendance, today: string, rewards = defaultRewards(), after: AfterLastDay = AFTER_LAST_DAY) {
  const current = resolveAttendance(stored, today, rewards, after)
  if (current.checkedToday) throw new Error('오늘은 이미 출석했어요.')
  if (current.completed) throw new Error(ATTENDANCE_COMPLETED_MESSAGE)
  const day = current.cycleDay + 1
  const reward = rewards[day - 1] ?? { day, credit: 0, milestone: false }
  const next: StoredAttendance = { cycleDay: day, lastCheckedOn: today, totalDays: current.totalDays + 1 }
  return { stored: next, state: resolveAttendance(next, today, rewards, after), reward }
}

/** The line's rewards at `credit` a day (the server's `rewardPerDay`) over `length` days; milestones stay decoration. */
export const rewardsOf = (credit: number, length = CYCLE_DAYS): AttendanceReward[] =>
  Array.from({ length: Math.max(1, Math.trunc(length) || CYCLE_DAYS) }, (_, index) => ({
    day: index + 1,
    credit,
    milestone: MILESTONE_DAYS.includes(index + 1),
  }))

/** The day before a `YYYY-MM-DD` key. */
export function previousDay(day: string) {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() - 1)
  return date.toISOString().slice(0, 10)
}

/** Days attended before today that count: all of them, or the unbroken run that ends yesterday. */
export function countedDays(earlier: ReadonlySet<string>, today: string, counting: AttendanceCounting = ATTENDANCE_COUNTING) {
  if (counting === 'cumulative') return earlier.size
  let run = 0
  for (let day = previousDay(today); earlier.has(day); day = previousDay(day)) run++
  return run
}

/**
 * The line from the business days attended (34 `ATTENDANCE` items) by the rules in attendance-config.ts (days attended,
 * not in a row; a filled line stops). `grantedToday`: a response said today's credits were just granted (the list may
 * not show it yet). `received`: today's button was pressed. Until then today's credits are `pendingCredit` (already in
 * the balance, not yet shown). Once the line is filled the server may still grant a day (it grants on the day's first
 * credit read whatever the line): nothing is held back then and there is nothing to check in.
 */
export function attendanceFromDays(
  days: Iterable<string>,
  today: string,
  options: { grantedToday?: boolean; received?: boolean; credit?: number; counting?: AttendanceCounting; after?: AfterLastDay } = {},
): AttendanceState {
  const after = options.after ?? AFTER_LAST_DAY
  const earlier = new Set(days)
  const serverToday = earlier.delete(today) || options.grantedToday === true
  const before = countedDays(earlier, today, options.counting)
  const credit = options.credit ?? DAILY_ATTENDANCE_CREDIT
  const rewards = rewardsOf(credit)
  const length = rewards.length
  // The line before today: the last check-in was some earlier day.
  const cycleDay = before === 0 ? 0 : after === 'stop' ? Math.min(before, length) : ((before - 1) % length) + 1
  const stored: StoredAttendance = { cycleDay, lastCheckedOn: before === 0 ? null : 'earlier', totalDays: earlier.size }
  const current = resolveAttendance(stored, today, rewards, after)
  if (current.completed) return { ...current, pendingCredit: 0 }
  if (serverToday && options.received) return { ...applyCheckIn(stored, today, rewards, after).state, pendingCredit: 0 }
  return serverToday ? { ...current, pendingCredit: credit, pendingDay: today } : { ...current, pendingCredit: 0 }
}
