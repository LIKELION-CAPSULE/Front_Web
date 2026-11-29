import assert from 'node:assert/strict'
import test from 'node:test'
import { ATTENDANCE_COMPLETED_MESSAGE, CYCLE_DAYS, DEFAULT_REWARDS } from '../src/features/attendance/attendance-config.ts'
import { applyCheckIn, dayKey, resolveAttendance } from '../src/features/attendance/attendance-model.ts'

test('a check-in advances one day, pays that day and cannot repeat the same day', () => {
  const first = applyCheckIn({ cycleDay: 0, lastCheckedOn: null }, '2026-11-24')
  assert.deepEqual(first.state, { cycleDay: 1, checkedToday: true, cycleLength: 14, completed: false, totalDays: 1, rewards: first.state.rewards })
  assert.equal(first.reward.credit, DEFAULT_REWARDS[0]!.credit)
  assert.throws(() => applyCheckIn(first.stored, '2026-11-24'))
  const seventh = applyCheckIn({ cycleDay: 6, lastCheckedOn: '2026-11-20' }, '2026-11-24')
  assert.equal(seventh.reward.milestone, true)
})

test('the line is 14 days with rewards marked on days 7 and 14; before the first check-in she is at the start (day 0)', () => {
  assert.equal(CYCLE_DAYS, 14)
  assert.equal(DEFAULT_REWARDS.length, 14)
  assert.deepEqual(DEFAULT_REWARDS.filter(reward => reward.milestone).map(reward => reward.day), [7, 14])
  const fresh = resolveAttendance({ cycleDay: 0, lastCheckedOn: null }, '2026-12-01')
  assert.deepEqual([fresh.cycleDay, fresh.checkedToday, fresh.completed], [0, false, false])
})

test('missing days never resets progress; a filled line stops: nothing more to check in', () => {
  // Five days away: still on day 3, nothing lost.
  assert.equal(resolveAttendance({ cycleDay: 3, lastCheckedOn: '2026-11-19' }, '2026-11-24').cycleDay, 3)
  const last = applyCheckIn({ cycleDay: 13, lastCheckedOn: '2026-12-13', totalDays: 13 }, '2026-12-14')
  assert.equal(last.reward.day, 14)
  assert.deepEqual([last.state.cycleDay, last.state.checkedToday, last.state.completed], [14, true, true])
  const nextDay = resolveAttendance(last.stored, '2026-12-15')
  assert.deepEqual([nextDay.cycleDay, nextDay.checkedToday, nextDay.completed], [14, false, true])
  assert.throws(() => applyCheckIn(last.stored, '2026-12-15'), { message: ATTENDANCE_COMPLETED_MESSAGE })
})

test('switchable: a filled line can start again at day 1 the next day (restart)', () => {
  const finished = { cycleDay: CYCLE_DAYS, lastCheckedOn: '2026-11-24' }
  assert.equal(resolveAttendance(finished, '2026-11-24', undefined, 'restart').cycleDay, CYCLE_DAYS)
  const nextDay = resolveAttendance(finished, '2026-11-25', undefined, 'restart')
  assert.deepEqual([nextDay.cycleDay, nextDay.checkedToday, nextDay.completed], [0, false, false])
  assert.equal(applyCheckIn(finished, '2026-11-25', undefined, 'restart').reward.day, 1)
})

test('total days keep counting', () => {
  const seventh = applyCheckIn({ cycleDay: 6, lastCheckedOn: '2026-11-23', totalDays: 11 }, '2026-11-24')
  assert.equal(seventh.state.totalDays, 12)
  const eighth = applyCheckIn(seventh.stored, '2026-11-25')
  assert.deepEqual([eighth.state.cycleDay, eighth.state.totalDays], [8, 13])
  // Older stores without the field never show fewer days than the current cycle.
  assert.equal(resolveAttendance({ cycleDay: 4, lastCheckedOn: null }, '2026-11-24').totalDays, 4)
})

test('day keys are local calendar days', () => {
  assert.equal(dayKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05')
})
