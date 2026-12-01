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
