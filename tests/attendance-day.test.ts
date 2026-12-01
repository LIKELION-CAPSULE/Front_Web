import assert from 'node:assert/strict'
import test from 'node:test'
import { CheckedStates, checkInResponse, currentAttendance, msUntilNextBusinessDay } from '../src/features/attendance/attendance-day.ts'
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

// Codex review (2026-12-03): a check-in sent at 23:59:59 and answered after the new day's read was cached under the day it
// arrived and written over the new day's read: the new day showed 「받음」 with no read again (the button hidden all day).
test('a check-in answered after midnight never marks the new day: it stays yesterday\'s and the new day is read again', () => {
  const requestDay = businessDay(seoul('2026-12-01T23:59:59'))
  const nowDay = businessDay(seoul('2026-12-02T00:00:02'))
  const checked = new CheckedStates<{ checkedToday: boolean }>()
  // 1. The new day's read lands first (not checked in yet).
  const newDayRead = { key: '7:0:0:2026-12-02', day: nowDay, state: { checkedToday: false } }
  checked.remember(7, nowDay, newDayRead.state)
  // 2. Then the late check-in answer (yesterday's): kept under its request day.
  checked.remember(7, requestDay, { checkedToday: true })
  assert.equal(checked.recall(7, nowDay), null)
  assert.deepEqual(checked.recall(7, requestDay), { checkedToday: true })
  const answered = checkInResponse(newDayRead, { key: '7:0:0:2026-12-01', requestDay, nowDay, state: { checkedToday: true } })
  assert.equal(answered.reread, true)
  assert.equal(answered.result, newDayRead)
  assert.equal(currentAttendance(answered.result, 7, nowDay)?.state.checkedToday, false)
})

test('a check-in answered the same day replaces the shown read, kept under that day', () => {
  const day = '2026-12-02'
  const shown = { key: '7:0:0:2026-12-02', day, state: { checkedToday: false } }
  const answered = checkInResponse(shown, { key: '7:0:0:2026-12-02', requestDay: day, nowDay: day, state: { checkedToday: true } })
  assert.equal(answered.reread, false)
  assert.deepEqual(answered.result, { key: shown.key, day, state: { checkedToday: true } })
  const checked = new CheckedStates<{ checkedToday: boolean }>()
  checked.remember(7, day, { checkedToday: true })
  assert.deepEqual(checked.recall(7, day), { checkedToday: true })
  assert.equal(checked.recall(8, day), null)
  assert.equal(checked.recall(undefined, day), null)
  checked.remember(7, day, { checkedToday: false })
  assert.equal(checked.recall(7, day), null)
})
