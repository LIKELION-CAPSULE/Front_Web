import assert from 'node:assert/strict'
import test from 'node:test'
import { AFTER_LAST_DAY, ATTENDANCE_COMPLETED_MESSAGE, ATTENDANCE_COUNTING, CYCLE_DAYS, DAILY_ATTENDANCE_CREDIT, DEFAULT_REWARDS } from '../src/features/attendance/attendance-config.ts'
import { attendanceFromDays, countedDays, previousDay } from '../src/features/attendance/attendance-model.ts'
import { attendanceFromApi } from '../src/features/attendance/attendance-service.ts'
import { ATTENDANCE_SOURCE } from '../src/features/attendance/attendance-source.ts'
import { CreditDataError } from '../src/features/credits/credits-data.ts'

const TODAY = '2026-11-27'
const days = (...keys: string[]) => keys

test('the reward table is 1,500 every day; milestones stay decoration only', () => {
  assert.ok(DEFAULT_REWARDS.every(reward => reward.credit === DAILY_ATTENDANCE_CREDIT))
  assert.equal(new Set(DEFAULT_REWARDS.map(reward => reward.credit)).size, 1)
  assert.deepEqual(DEFAULT_REWARDS.filter(reward => reward.milestone).map(reward => reward.day), [7, 14])
  // The switches as shipped: the server as it is, 14 days, counted cumulatively, stopping once filled.
  assert.deepEqual([ATTENDANCE_SOURCE, CYCLE_DAYS, ATTENDANCE_COUNTING, AFTER_LAST_DAY], ['credits', 14, 'cumulative', 'stop'])
})

test('credits source: today granted, not yet received → not checked in, 1,500 pending; received → the next day of the cycle', () => {
  const earlier = days('2026-11-20', '2026-11-22', '2026-11-25', '2026-11-26')
  const before = attendanceFromDays([...earlier, TODAY], TODAY)
  assert.deepEqual([before.cycleDay, before.checkedToday, before.totalDays, before.pendingCredit], [4, false, 4, 1500])
  const after = attendanceFromDays([...earlier, TODAY], TODAY, { received: true })
  assert.deepEqual([after.cycleDay, after.checkedToday, after.totalDays, after.pendingCredit], [5, true, 5, 0])
  // The flag says granted before 34 shows it.
  assert.equal(attendanceFromDays(earlier, TODAY, { grantedToday: true }).pendingCredit, 1500)
  // Nothing granted today (the page stayed open past 05:00): nothing pending, not checked in.
  const stale = attendanceFromDays(earlier, TODAY, { received: true })
  assert.deepEqual([stale.cycleDay, stale.checkedToday, stale.pendingCredit], [4, false, 0])
  // A first day ever.
  assert.deepEqual([attendanceFromDays([TODAY], TODAY).cycleDay, attendanceFromDays([TODAY], TODAY, { received: true }).cycleDay], [0, 1])
})

/** `count` business days before TODAY, every other day (missed days in between). */
const spread = (count: number) => Array.from({ length: count }, (_, index) => {
  let day = TODAY
  for (let back = 0; back < 2 * (index + 1); back++) day = previousDay(day)
  return day
})

test('cumulative: missed days change nothing; the 14th day fills the line, and then it stops', () => {
  const thirteen = spread(13)
  assert.equal(attendanceFromDays(thirteen, TODAY).cycleDay, 13)
  const last = attendanceFromDays([...thirteen, TODAY], TODAY, { received: true })
  assert.deepEqual([last.cycleDay, last.checkedToday, last.completed, last.pendingCredit], [14, true, true, 0])
  // A later day: the server still grants on the day's first credit read, but the line is filled — nothing pending,
  // nothing to check in.
  const fourteen = spread(14)
  const after = attendanceFromDays([...fourteen, TODAY], TODAY)
  assert.deepEqual([after.cycleDay, after.checkedToday, after.completed, after.pendingCredit], [14, false, true, 0])
  assert.equal(attendanceFromDays(fourteen, TODAY, { grantedToday: true }).pendingCredit, 0)
  // Switchable: restart begins a new line instead.
  assert.equal(attendanceFromDays([...fourteen, TODAY], TODAY, { received: true, after: 'restart' }).cycleDay, 1)
})

test('consecutive (switchable): only the unbroken run ending yesterday counts', () => {
  assert.equal(previousDay('2026-12-01'), '2026-11-30')
  assert.equal(previousDay('2027-01-01'), '2026-12-31')
  const set = new Set(['2026-11-20', '2026-11-24', '2026-11-25', '2026-11-26'])
  assert.equal(countedDays(set, TODAY, 'cumulative'), 4)
  assert.equal(countedDays(set, TODAY, 'consecutive'), 3)
  assert.equal(countedDays(new Set(['2026-11-25']), TODAY, 'consecutive'), 0)
  assert.equal(attendanceFromDays([...set, TODAY], TODAY, { received: true, counting: 'consecutive' }).cycleDay, 4)
})

test('attendance-api source (proposed GET /attendance): the line as sent; required fields checked', () => {
  const state = attendanceFromApi({ checkedToday: false, cycleDay: 4, totalDays: 11, rewardPerDay: 1500 })
  assert.deepEqual([state.cycleDay, state.checkedToday, state.totalDays, state.pendingCredit, state.cycleLength, state.completed], [4, false, 11, 0, 14, false])
  assert.ok(state.rewards.every(reward => reward.credit === 1500))
  assert.equal(attendanceFromApi({ checkedToday: true, cycleDay: 19 }).cycleDay, 14)
  assert.equal(attendanceFromApi({ checkedToday: true, cycleDay: 3, rewardPerDay: 0 }).rewards[0]?.credit, 1500)
  for (const broken of [null, {}, { checkedToday: true }, { cycleDay: 2 }, { checkedToday: 'yes', cycleDay: 2 }]) {
    assert.throws(() => attendanceFromApi(broken as never), CreditDataError)
  }
})

test('attendance-api source: cycleLength (the server setting) wins; a filled line is completed', () => {
  const custom = attendanceFromApi({ checkedToday: false, cycleDay: 9, cycleLength: 10 } as never)
  assert.deepEqual([custom.cycleLength, custom.rewards.length, custom.completed], [10, 10, false])
  assert.deepEqual(custom.rewards.filter(reward => reward.milestone).map(reward => reward.day), [7])
  const filled = attendanceFromApi({ checkedToday: false, cycleDay: 14, cycleLength: 14 } as never)
  assert.deepEqual([filled.cycleDay, filled.completed], [14, true])
  for (const odd of [0, -3, Number.NaN, '14']) {
    assert.equal(attendanceFromApi({ checkedToday: false, cycleDay: 2, cycleLength: odd } as never).cycleLength, 14)
  }
})
