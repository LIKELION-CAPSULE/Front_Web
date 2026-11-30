import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getRecordRange,
  periodDays,
  recordsInRange,
  recordSummary,
} from '../src/features/reports/record-period.ts'
import type { StudyRecord } from '../src/features/demo/types.ts'
import { dayKey } from '../src/shared/lib/format.ts'

const record = (endedAt: number, patch: Partial<StudyRecord> = {}): StudyRecord => ({
  id: String(endedAt),
  roomId: 'dawn-library',
  characterIds: ['chaerin'],
  tier: 'standard',
  startedAt: endedAt - 60000,
  endedAt,
  studySeconds: 60,
  focusSeconds: 60,
  awaySeconds: 0,
  returns: 0,
  completed: true,
  automatic: false,
  ...patch,
})

test('weeks use Monday and Seoul calendar dates across the UTC and year boundary', () => {
  const range = getRecordRange('week', Date.parse('2026-01-04T15:01:00Z'))
  assert.equal(range.today, '2026-01-05')
  assert.equal(range.startDay, '2026-01-05')
  assert.equal(range.endDay, '2026-01-11')
  const crossing = getRecordRange('week', Date.parse('2026-01-01T08:00:00+09:00'))
  assert.equal(crossing.startDay, '2026-01-01')
  assert.equal(crossing.endDay, '2026-01-04')
  assert.equal(periodDays(crossing).length, 4)
})

test('month and year ranges include leap days and exclude the next local midnight', () => {
  const now = Date.parse('2028-02-12T00:05:00+09:00')
  const month = getRecordRange('month', now)
  assert.equal(periodDays(month).length, 29)
  assert.equal(month.endDay, '2028-02-29')
  assert.equal(dayKey(month.end), '2028-03-01')
  const year = getRecordRange('year', now)
  assert.equal(periodDays(year).length, 366)
  assert.equal(year.startDay, '2028-01-01')
  assert.equal(year.endDay, '2028-12-31')
})

test('week navigation shifts full Seoul weeks and keeps the real today', () => {
  const now = Date.parse('2026-01-01T08:00:00+09:00')
  const previous = getRecordRange('week', now, -1)
  assert.equal(previous.startDay, '2026-01-01')
  assert.equal(previous.endDay, '2026-01-04')
  assert.equal(previous.today, '2026-01-01')
  assert.equal(previous.label, '이번 주')
  const next = getRecordRange('week', now, 1)
  assert.equal(next.startDay, '2026-01-05')
  assert.equal(next.endDay, '2026-01-11')
  assert.equal(periodDays(next).length, 7)
})

test('month navigation handles short months and crosses year boundaries without day overflow', () => {
  const now = Date.parse('2028-01-31T23:30:00+09:00')
  const next = getRecordRange('month', now, 1)
  assert.equal(next.startDay, '2028-02-01')
  assert.equal(next.endDay, '2028-02-29')
  assert.equal(next.dateLabel, '2028년 2월')
  assert.equal(next.today, '2028-01-31')
  const previous = getRecordRange('month', now, -1)
  assert.equal(previous.startDay, '2027-12-01')
  assert.equal(previous.endDay, '2027-12-31')
  assert.equal(previous.dateLabel, '2027년 12월')
  assert.equal(getRecordRange('month', now, 13).startDay, '2029-02-01')
})

test('record filtering uses the day a connection started (midnight Seoul boundary), newest first', () => {
  const range = getRecordRange('month', Date.parse('2026-10-27T10:00:00+09:00'))
  const startingAt = (startedAt: number) => record(startedAt + 60000)
  const HOUR = 3_600_000
  const source = [
    startingAt(range.start - 1), // 09-30 23:59 → 09-30
    startingAt(range.start), // 10-01 00:00 → 10-01
    startingAt(range.start + 5 * HOUR), // 10-01 05:00 → 10-01
    startingAt(range.end - 1), // 10-31 23:59 → 10-31
    startingAt(range.end), // 11-01 00:00 → 11-01
    startingAt(range.end + 4 * HOUR), // 11-01 04:00 → 11-01
  ]
  assert.deepEqual(
    recordsInRange(source, range).map((item) => item.startedAt),
    [range.end - 1, range.start + 5 * HOUR, range.start],
  )
})

test('week, month and year ends follow the midnight boundary (04:59 and 05:00 are no edge)', () => {
  const at = (text: string) => record(Date.parse(text) + 60000)
  const cases = [
    // Week 11-23 (Mon) – 11-29 (Sun).
    { range: getRecordRange('week', Date.parse('2026-11-25T12:00:00+09:00')), inside: ['2026-11-23T00:00:00+09:00', '2026-11-23T04:59:00+09:00', '2026-11-29T23:59:00+09:00'], outside: ['2026-11-22T23:59:00+09:00', '2026-11-30T00:00:00+09:00', '2026-11-30T04:59:00+09:00'] },
    // November.
    { range: getRecordRange('month', Date.parse('2026-11-25T12:00:00+09:00')), inside: ['2026-11-01T00:00:00+09:00', '2026-11-01T03:00:00+09:00', '2026-11-30T23:59:00+09:00'], outside: ['2026-10-31T23:59:00+09:00', '2026-12-01T00:00:00+09:00', '2026-12-01T02:00:00+09:00'] },
    // 2026.
    { range: getRecordRange('year', Date.parse('2026-11-25T12:00:00+09:00')), inside: ['2026-01-01T00:00:00+09:00', '2026-12-31T23:59:00+09:00'], outside: ['2027-01-01T00:00:00+09:00', '2027-01-01T04:30:00+09:00'] },
  ]
  for (const { range, inside, outside } of cases) {
    const found = new Set(recordsInRange([...inside, ...outside].map(at), range).map((item) => item.startedAt))
    for (const text of inside) assert.ok(found.has(Date.parse(text)), `${range.period} includes ${text}`)
    for (const text of outside) assert.ok(!found.has(Date.parse(text)), `${range.period} leaves out ${text}`)
  }
})

test('period summaries weight focus by time and count companions once', () => {
  const summary = recordSummary([
    record(1, { studySeconds: 60, focusSeconds: 60, characterIds: ['chaerin', 'sua'] }),
    record(2, { studySeconds: 180, focusSeconds: 0, characterIds: ['sua', 'dahee'] }),
  ])
  assert.deepEqual(summary, { seconds: 240, focusRate: 25, sessions: 2, companions: 3 })
  assert.deepEqual(recordSummary([]), { seconds: 0, focusRate: 0, sessions: 0, companions: 0 })
})
