import { applyCheckIn, attendanceFromDays, resolveAttendance, rewardsOf, type AttendanceState, type StoredAttendance } from './attendance-model.ts'
import { CYCLE_DAYS, DAILY_ATTENDANCE_CREDIT } from './attendance-config.ts'
import { attendanceSource, type AttendanceSource } from './attendance-source.ts'
import { checkInAttendance, getAttendance, getCreditTransactions, getCredits } from '../backend/server-api.ts'
import { attendanceGrantFor, serverCreditsWriter, takeAttendanceGrant } from '../backend/server-credits.ts'
import { forgetServerData } from '../backend/server-data-cache.ts'
import { creditPage, CreditDataError } from '../credits/credits-data.ts'
import { ApiError, type ApiClient } from '../../shared/api/client.ts'
import type { AttendanceStatusResponse } from '../../shared/api/types.ts'
import { businessDay } from '../../shared/lib/format.ts'

/**
 * The only place that talks to the server about attendance. Two adapters, picked by attendance-source.ts:
 *
 * `credits` — the server before the attendance API (docs/BACKEND_API.md 4.5; kept to switch back): the day's 1,500 is
 *   granted on the day's first credit read. Days attended = business days (from midnight KST, `DAY_START_HOUR`) of 34 `filter=ATTENDANCE` items; today also
 *   counts when a response said `attendanceGrantedNow`. The line counts days attended, not days in a row (missing a day
 *   changes nothing; a filled 14-day line stops, attendance-config.ts). Today stays 「not yet」
 *   until the button is pressed: it plays receiving the 1,500 already in the balance (`pendingCredit`), remembered
 *   for the day in this browser. Credits are not read again for it.
 * `attendance-api` — now (52 · 53, deployed 2026-11-29): `GET /attendance` (`cycleLength`, the server's setting, wins
 *   over `CYCLE_DAYS`), `POST /attendance/check-in` (201 `{ granted, cycleDay, credits }`). The check-in's credit
 *   summary refreshes the chips at once. 409 `ALREADY_CHECKED_IN` (today already in, e.g. still granted on the day's
 *   first credit read) and `ATTENDANCE_COMPLETED` (every day filled) are not errors: the line is read again and shown
 *   as today done / complete.
 */
type Client = Pick<ApiClient, 'request'>
export type CheckInResult = { state: AttendanceState; credit: number }
type Adapter = {
  fetch: (client: Client, userId: number, today: string) => Promise<AttendanceState>
  checkIn: (client: Client, userId: number, today: string, current: AttendanceState) => Promise<CheckInResult>
}

// ── credits: the server as it is ──

/** 34 pages read for the day count: 50 days each (one attendance a day), so ten pages are 500 days. */
const ATTENDANCE_PAGE_SIZE = 50
const ATTENDANCE_MAX_PAGES = 10
const receivedKey = (userId: number) => `capsule-attendance-received:${userId}`

/** Business days with an attendance grant, newest first, from 34 `filter=ATTENDANCE`. */
export async function attendanceDays(client: Client): Promise<string[]> {
  const days = new Set<string>()
  let cursor: string | null = null
  for (let page = 0; page < ATTENDANCE_MAX_PAGES; page++) {
    const result = creditPage(await getCreditTransactions(client, { filter: 'ATTENDANCE', cursor, size: ATTENDANCE_PAGE_SIZE }))
    for (const entry of result.entries) if (entry.kind === 'attendance') days.add(businessDay(entry.at))
    if (!result.nextCursor) break
    cursor = result.nextCursor
  }
  return [...days]
}

function readReceived(userId: number): string | null {
  try { return localStorage.getItem(receivedKey(userId)) } catch { return null }
}
function writeReceived(userId: number, today: string) {
  try { localStorage.setItem(receivedKey(userId), today) } catch { /* Shown as received until the page reloads. */ }
}

/** The last days read per account, so a check-in does not read 34 again. */
const lastDays = new Map<number, string[]>()

const creditsAdapter: Adapter = {
  async fetch(client, userId, today) {
    const days = await attendanceDays(client)
    lastDays.set(userId, days)
    const grant = attendanceGrantFor(userId)
    return attendanceFromDays(days, today, { grantedToday: !!grant, received: readReceived(userId) === today, credit: grant?.amount })
  },
  async checkIn(client, userId, today, current) {
    if (current.checkedToday) throw new Error('오늘은 이미 출석했어요.')
    // Every day filled: nothing to receive; the line simply stays filled.
    if (current.completed) return { state: { ...current, pendingCredit: 0 }, credit: 0 }
    let credit = current.pendingDay && current.pendingDay !== today ? 0 : (current.pendingCredit ?? 0)
    if (!credit) {
      // Today was never granted (the page stayed open past midnight): only a credit read grants it (4.5).
      const noteCredits = serverCreditsWriter()
      noteCredits(await getCredits(client), userId)
      const state = await creditsAdapter.fetch(client, userId, today)
      credit = state.pendingCredit ?? 0
      if (state.checkedToday) return { state, credit: 0 }
      if (state.completed) return { state, credit: 0 }
      if (!credit) throw new Error('출석을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.')
    }
    writeReceived(userId, today)
    takeAttendanceGrant(userId)
    const state = attendanceFromDays(lastDays.get(userId) ?? [], today, { grantedToday: true, received: true, credit })
    return { state, credit }
  },
}

// ── attendance-api: 52 · 53 (deployed 2026-11-29) ──

/** `GET /attendance` → the line. Throws without `checkedToday` and `cycleDay`; `cycleLength` defaults to `CYCLE_DAYS`. */
export function attendanceFromApi(dto: AttendanceStatusResponse | null | undefined): AttendanceState {
  if (!dto || typeof dto.checkedToday !== 'boolean' || typeof dto.cycleDay !== 'number' || !Number.isFinite(dto.cycleDay)) {
    throw new CreditDataError('출석 정보를 확인하지 못했어요.')
  }
  const cycleLength = typeof dto.cycleLength === 'number' && Number.isFinite(dto.cycleLength) && dto.cycleLength >= 1 ? Math.trunc(dto.cycleLength) : CYCLE_DAYS
  const cycleDay = Math.min(cycleLength, Math.max(0, Math.trunc(dto.cycleDay)))
  const credit = typeof dto.rewardPerDay === 'number' && dto.rewardPerDay > 0 ? dto.rewardPerDay : DAILY_ATTENDANCE_CREDIT
  const totalDays = typeof dto.totalDays === 'number' && dto.totalDays >= 0 ? Math.max(cycleDay, Math.trunc(dto.totalDays)) : cycleDay
  return {
    cycleDay,
    checkedToday: dto.checkedToday,
    cycleLength,
    completed: cycleDay >= cycleLength,
    totalDays,
    rewards: rewardsOf(credit, cycleLength),
    pendingCredit: 0,
  }
}

const apiAdapter: Adapter = {
  fetch: async (client) => attendanceFromApi(await getAttendance(client)),
  async checkIn(client, userId, _today, current) {
    // Every day filled: nothing to send (the hero offers 친구 초대 instead); the line simply stays filled.
    if (current.completed && !current.checkedToday) return { state: { ...current, pendingCredit: 0 }, credit: 0 }
    try {
      const noteCredits = serverCreditsWriter()
      const result = await checkInAttendance(client)
      noteCredits(result.credits, userId)
      const credit = typeof result.granted === 'number' && result.granted > 0 ? result.granted : current.rewards[0]?.credit ?? DAILY_ATTENDANCE_CREDIT
      const length = current.cycleLength
      const cycleDay = typeof result.cycleDay === 'number' ? Math.min(length, Math.max(1, Math.trunc(result.cycleDay))) : Math.min(length, current.cycleDay + 1)
      return { state: { ...current, cycleDay, checkedToday: true, completed: cycleDay >= length, totalDays: current.totalDays + 1, pendingCredit: 0 }, credit }
    } catch (error) {
      if (!(error instanceof ApiError) || (error.code !== 'ALREADY_CHECKED_IN' && error.code !== 'ATTENDANCE_COMPLETED')) throw error
      // Not a failure to show: today is already in (the server may still grant the day on its first credit read, 33
      // `attendanceGrantedNow`, before any check-in) or every day is filled. The line is read again and shown as it is
      // — today done, or the line complete — with no amount played (it is already in the balance).
      const read = await getAttendance(client).then(attendanceFromApi).catch(() => null)
      const base = read ?? current
      const state: AttendanceState = error.code === 'ALREADY_CHECKED_IN'
        ? { ...base, checkedToday: true, pendingCredit: 0 }
        : { ...base, cycleDay: Math.max(base.cycleDay, base.cycleLength), completed: true, pendingCredit: 0 }
      return { state, credit: 0 }
    }
  },
}

const ADAPTERS: Record<AttendanceSource, Adapter> = { credits: creditsAdapter, 'attendance-api': apiAdapter }

// ── Development override (AttendanceDevPanel): any day of the line, nothing sent ──
const devOverride = new Map<number, StoredAttendance>()

/**
 * `credits` source only: today's 1,500 counts as received without the button — the header has shown the full balance
 * (the home page was left while it held the amount back, or another screen showed it first; use-credit-display.ts).
 * The server granted it on the day's first credit read, so this only stops the home path from holding it back again:
 * coming back home the same day shows today 「받음」. Nothing is sent. The attendance API has its own check-in, so
 * nothing happens there. Returns whether it was recorded.
 */
export function markAttendanceReceived(
  userId: number,
  source: AttendanceSource = attendanceSource(),
  now = Date.now(),
  day = businessDay(now),
): boolean {
  if (source !== 'credits' || devOverride.has(userId)) return false
  if (day !== businessDay(now)) return false
  if (readReceived(userId) === day) return false
  writeReceived(userId, day)
  return true
}

/**
 * Whether the home path may still hold today's credits back from the header chip (`credits` source, today not received
 * yet in this browser). While the first attendance read is on its way the chip cannot know which number to show, so
 * it waits instead of showing the full balance and dropping by 1,500 when the read lands.
 */
export function creditHoldPossible(
  userId: number,
  source: AttendanceSource = attendanceSource(),
  now = Date.now(),
): boolean {
  return source === 'credits' && !devOverride.has(userId) && readReceived(userId) !== businessDay(now)
}

export type AttendanceHold = {
  amount: number
  userId: number
  day: string
  release: () => void
}

/**
 * Releases a home-page credit hold on unmount. When still on the hold's business day, marks that exact day as
 * received for the hold's owner and lands the chip animation; if midnight has passed, only releases the stale hold.
 */
export function settleAttendanceHold(
  hold: AttendanceHold | null,
  land: (amount: number, release?: () => void) => void,
  options: { now?: number; source?: AttendanceSource } = {},
): 'none' | 'landed' | 'released' {
  if (!hold) return 'none'
  const now = options.now ?? Date.now()
  if (hold.day !== businessDay(now)) {
    hold.release()
    return 'released'
  }
  markAttendanceReceived(hold.userId, options.source, now, hold.day)
  land(hold.amount, hold.release)
  return 'landed'
}

/**
 * Another screen than home shows a balance read today (`creditsAgeMs` ago): it already includes today's grant
 * (granted on the day's first credit read), so the home path must not hold it back later (`markAttendanceReceived`).
 * Not during the service tour, which reads no credits.
 */
export function balanceShownAwayFromHome(pathname: string, touring: boolean, creditsAgeMs: number, now = Date.now()): boolean {
  if (pathname === '/' || touring || !Number.isFinite(creditsAgeMs) || creditsAgeMs < 0) return false
  return businessDay(now - creditsAgeMs) === businessDay(now)
}

export async function fetchAttendance(client: Client, userId: number, source: AttendanceSource = attendanceSource()): Promise<AttendanceState> {
  const today = businessDay()
  const override = devOverride.get(userId)
  if (override) return { ...resolveAttendance(override, today), pendingCredit: 0 }
  return ADAPTERS[source].fetch(client, userId, today)
}

export async function postCheckIn(client: Client, userId: number, current: AttendanceState, source: AttendanceSource = attendanceSource()): Promise<CheckInResult> {
  const today = businessDay()
  const override = devOverride.get(userId)
  if (override) {
    const result = applyCheckIn(override, today)
    devOverride.set(userId, result.stored)
    return { state: { ...result.state, pendingCredit: 0 }, credit: result.reward.credit }
  }
  const result = await ADAPTERS[source].checkIn(client, userId, today, current)
  // The balance and the ledger changed on the server: 내 크레딧 reads them again next time instead of showing the kept
  // ones (server-data-cache.ts `credits:` · `credits-activity:`). The header chip already has the check-in's summary.
  forgetServerData(String(userId), 'credits')
  return result
}

/** Development only: jump to any day of the line to replay a check-in (the view only; nothing is sent). */
export function setMockAttendance(userId: number, cycleDay: number, checkedToday: boolean) {
  devOverride.set(userId, { cycleDay, lastCheckedOn: checkedToday ? businessDay() : null, totalDays: cycleDay })
}
