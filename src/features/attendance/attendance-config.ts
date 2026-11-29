/** Everything tunable about attendance: the line of days, its rewards and 채린's lines on the home path. */

/**
 * The attendance rules (user, 2026-11-29: the beta runs 14 days, 12/1–14, so the path ends with the beta). Not final
 * until the backend's attendance API lands; change them here only:
 * - `CYCLE_DAYS`: days in the line. The home path's art has a start spot and 14 pads (assets/attendance/path); a
 *   different length needs new art. The attendance API may send its own `cycleLength`, which wins.
 * - `ATTENDANCE_COUNTING`: `'cumulative'` (missing a day changes nothing, progress waits) or `'consecutive'` (a missed
 *   day starts again from day 1).
 * - `AFTER_LAST_DAY`: `'stop'` (all days filled: nothing more to check in, no more rewards) or `'restart'` (the next
 *   day starts a new line at day 1).
 * The `credits` source counts the line from 34 with these (attendance-model.ts `attendanceFromDays`); with the
 * attendance API the server counts it (the local mock with these).
 */
export const CYCLE_DAYS = 14
export type AttendanceCounting = 'cumulative' | 'consecutive'
export const ATTENDANCE_COUNTING: AttendanceCounting = 'cumulative'
export type AfterLastDay = 'stop' | 'restart'
export const AFTER_LAST_DAY: AfterLastDay = 'stop'

/** Every day's attendance reward (docs/BACKEND_API.md 4.5; user decision 2026-11-27): 1,500, the same each day. */
export const DAILY_ATTENDANCE_CREDIT = 1500

/** Days the path decorates as rewards: the capsule over day 7 (halfway) and day 14 (the end). Decoration only. */
export const MILESTONE_DAYS: readonly number[] = [7, 14]

/** The line's days. The reward is the same every day; milestones never show a different amount. */
export const DEFAULT_REWARDS = Array.from({ length: CYCLE_DAYS }, (_, index) => ({
  day: index + 1,
  credit: DAILY_ATTENDANCE_CREDIT,
  milestone: MILESTONE_DAYS.includes(index + 1),
}))

/** Shown when every day is filled (`AFTER_LAST_DAY` `'stop'`; the API's 409 `ATTENDANCE_COMPLETED`). */
export const ATTENDANCE_COMPLETED_MESSAGE = `${CYCLE_DAYS}일 출석을 모두 채웠어요.`

/** What 채린 says on the home attendance path: one line per day reached, and the lines while today is still open. */
export const ATTENDANCE_PATH_LINES = {
  speaker: '채린',
  days: [
    '안녕! 앞으로 잘 부탁해!',
    '오늘도 와 줬네? 반가워!',
    '벌써 3일째야. 이제 좀 익숙해졌지?',
    '4일째! 같이 걷는 길이 조금씩 길어지네.',
    '5일째야. 오늘도 와 줘서 고마워.',
    '내일이면 일주일이야. 저기 캡슐 보이지?',
    '일주일 채웠다! 오늘 1,500 크레딧, 캡슐에 담아 줄게.',
    '8일째. 이제 반을 넘었어!',
    '9일째야. 네가 오는 시간, 이제 기다려지더라.',
    '10일째! 끝까지 네 칸 남았어.',
    '11일째야. 오늘도 한 칸 더 왔네.',
    '12일째. 길 끝이 가까워졌어.',
    '내일이면 14일째야. 마지막 칸에서 기다릴게!',
    '14일 다 채웠다! 오늘 1,500 크레딧, 마지막 캡슐에 담아 줄게.',
  ],
  /** Before the first check-in, at the start spot. */
  start: '안녕! 오늘 출석하면 첫 발판으로 갈 수 있어.',
  /** A day already reached, today not checked in yet. */
  waiting: '왔구나! 오늘도 출석하고 한 칸 더 가 보자.',
  /** Every day filled (`AFTER_LAST_DAY` `'stop'`), a later day. */
  completed: '14일 길을 다 걸었어. 함께 와 줘서 고마워!',
} as const
