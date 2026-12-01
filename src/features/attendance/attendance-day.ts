import { DAY_START_MS, nextSeoulMidnight } from '../../shared/lib/format.ts'

/** A read of the account's attendance, kept with the business day it was read on (format.ts `businessDay`). */
export type DatedAttendance<T> = { key: string; day: string; state: T }

/**
 * The read this render may show: this account's, and read on `today`'s business day. A read from an earlier day never
 * shows: its `checkedToday` is that day's, so a home page left open past midnight (or a tab come back to the next day)
 * would still say 「받음」 for a day not checked in yet.
 */
export function currentAttendance<T>(result: DatedAttendance<T> | null, userId: number | undefined, today: string): DatedAttendance<T> | null {
  return result && userId !== undefined && result.key.startsWith(`${userId}:`) && result.day === today ? result : null
}

/** Milliseconds until the next business day starts (Seoul, `DAY_START_HOUR`): when attendance is read again. */
export function msUntilNextBusinessDay(now = Date.now()): number {
  return nextSeoulMidnight(now - DAY_START_MS) + DAY_START_MS - now
}

/**
 * The last 「checked in」 state per account, kept with the business day it is for (the day the read or the check-in was
 * sent on, never the day its answer arrived): shown at once coming back home that same day, never on another.
 */
export class CheckedStates<T extends { checkedToday: boolean }> {
  private readonly entries = new Map<number, { day: string; state: T }>()
  remember(userId: number, day: string, state: T) {
    if (state.checkedToday) this.entries.set(userId, { day, state })
    else this.entries.delete(userId)
  }
  recall(userId: number | undefined, today: string): T | null {
    if (userId === undefined) return null
    const entry = this.entries.get(userId)
    return entry && entry.day === today ? entry.state : null
  }
}

/**
 * A check-in's answer. Sent on `requestDay`; `nowDay` is the business day when it arrived. Arriving on another day (sent
 * just before midnight, answered after the new day's read), it is that earlier day's check-in: the read shown stays and
 * the new day is read again (`reread`), so its `checkedToday: false` is never replaced by yesterday's true.
 */
export function checkInResponse<T>(previous: DatedAttendance<T> | null, { key, requestDay, nowDay, state }: {
  key: string
  requestDay: string
  nowDay: string
  state: T
}): { result: DatedAttendance<T> | null; reread: boolean } {
  if (requestDay !== nowDay) return { result: previous, reread: true }
  return { result: { key: previous?.key ?? key, day: requestDay, state }, reread: false }
}
