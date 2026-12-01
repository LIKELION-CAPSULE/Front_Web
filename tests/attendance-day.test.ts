import assert from 'node:assert/strict'
import test from 'node:test'
import { currentAttendance, msUntilNextBusinessDay } from '../src/features/attendance/attendance-day.ts'
import { businessDay } from '../src/shared/lib/format.ts'

const seoul = (text: string) => Date.parse(`${text}+09:00`)

// Production bug (review 2026-12-02): the home page read attendance once, so a page left open past 00:00 (or a tab come
// back to the next day) kept yesterday's `checkedToday` — 「받음」 for a day not checked in yet.
test('a read from an earlier business day is never shown, even for the same account and request', () => {
  const yesterday = businessDay(seoul('2026-12-01T23:59:00'))
  const today = businessDay(seoul('2026-12-02T00:00:01'))
  const read = { key: '7:0:0:2026-12-01', day: yesterday, state: { checkedToday: true } }
  assert.equal(currentAttendance(read, 7, yesterday), read)
  assert.equal(currentAttendance(read, 7, today), null)
})

test('a read of another account never shows; nothing shows without an account', () => {
  const read = { key: '7:0:0:2026-12-02', day: '2026-12-02', state: { checkedToday: false } }
  assert.equal(currentAttendance(read, 8, '2026-12-02'), null)
  assert.equal(currentAttendance(read, undefined, '2026-12-02'), null)
  assert.equal(currentAttendance(null, 7, '2026-12-02'), null)
})

test('the next read is due at the next 00:00 Seoul', () => {
  assert.equal(msUntilNextBusinessDay(seoul('2026-12-01T23:59:00')), 60_000)
  assert.equal(msUntilNextBusinessDay(seoul('2026-12-02T00:00:00')), 86_400_000)
  assert.equal(msUntilNextBusinessDay(seoul('2026-12-02T09:30:00')), 14.5 * 3_600_000)
  const now = seoul('2026-12-02T18:12:34')
  assert.notEqual(businessDay(now + msUntilNextBusinessDay(now)), businessDay(now))
  assert.equal(businessDay(now + msUntilNextBusinessDay(now) - 1), businessDay(now))
})
