import assert from 'node:assert/strict'
import test from 'node:test'
import { buildCapsuleCalendar, defaultCapsuleDay } from '../src/features/records/capsule-calendar.ts'
import { connectionDayKey } from '../src/features/records/connection-day.ts'
import { isDayRecord } from '../src/features/records/records-source.ts'
import {
  SAMPLE_SERVER_ID_BASE, isSampleConnection, sampleMates, sampleRange, tourSampleRecords, wantsTourSample,
} from '../src/features/records/tour-sample-records.ts'
import { getRecordRange } from '../src/features/reports/record-period.ts'

// The tour's 「내 기록」 step on an account with no record (user feedback 2026-12-01): example records, only then, only
// during the tour, built locally (no server id of the example is real).

const catalog = [
  { id: 'chaerin', characterId: '4', name: '채린' },
  { id: 'dohyun', characterId: '5', name: '서도현' },
  { id: 'third', characterId: '6', name: '셋째' },
]
const mates = sampleMates(catalog)

test('the example is wanted only on the tour\'s records step, once the real screen has settled with nothing in it', () => {
  const settled = { tour: 'records', settled: true, empty: true }
  assert.equal(wantsTourSample(settled), true)
  // Outside the tour (no `?tour=`, or another step) there is never an example.
  assert.equal(wantsTourSample({ ...settled, tour: null }), false)
  assert.equal(wantsTourSample({ ...settled, tour: 'my-mates' }), false)
  // Real records are shown as they are.
  assert.equal(wantsTourSample({ ...settled, empty: false }), false)
  // Still reading, or failed: the real screen (skeleton, error) stays.
  assert.equal(wantsTourSample({ ...settled, settled: false }), false)
})

test('the example mates are the first two launch mates, with made-up server ids that no real answer can have', () => {
  assert.deepEqual(mates.map(mate => mate.id), ['chaerin', 'dohyun'])
  for (const mate of mates) for (const id of mate.serverIds) assert.ok(id > SAMPLE_SERVER_ID_BASE)
  assert.deepEqual(sampleMates([]), [])
})

test('a mid-week example has connections on several days of the week so far, of both mates, none in the future', () => {
  const now = Date.parse('2026-12-04T15:00:00+09:00') // Friday
  const range = getRecordRange('week', now)
  const data = tourSampleRecords(range, mates, now)
  assert.equal(data.mateId, null)
  assert.ok(data.totals.connectionCount >= 3)
  assert.ok(data.totals.connectedDays >= 3)
  assert.equal(data.matesInRange, 2)
  assert.ok(data.records.length > 0)
  for (const record of data.records) {
    assert.ok(record.endedAt <= now, 'only connections that are over')
    assert.ok(connectionDayKey(record) >= range.startDay && connectionDayKey(record) <= range.today)
  }
  // Real connections (the newest of each mate) are marked as the example's and never look like a server id.
  const real = data.records.filter(record => !isDayRecord(record))
  assert.ok(real.length > 0)
  for (const record of real) assert.ok(isSampleConnection(record.id))
  // The board's calendar fills days of the week and picks a default day, as for real data.
  const calendar = buildCapsuleCalendar(data.records, range, new Map(), data.connectionCounts, data.shortDays)
  assert.ok(calendar.days.filter(day => day.sessions > 0).length >= 3)
  assert.ok(defaultCapsuleDay(calendar.days))
})

test('early in the week the example is drawn for the week before (a Monday must not show one capsule)', () => {
  const now = Date.parse('2026-12-01T12:00:00+09:00') // Tuesday: two days begun
  const range = getRecordRange('week', now)
  const previous = getRecordRange('week', now, -1)
  assert.equal(sampleRange(range, previous), previous)
  const data = tourSampleRecords(sampleRange(range, previous), mates, now)
  assert.equal(data.range.startDay, previous.startDay)
  assert.ok(data.totals.connectedDays >= 3)
  // Late enough in the week, or without a week before, it stays on this one.
  const later = Date.parse('2026-12-04T12:00:00+09:00')
  assert.equal(sampleRange(getRecordRange('week', later), getRecordRange('week', later, -1)).startDay, getRecordRange('week', later).startDay)
  assert.equal(sampleRange(range, null), range)
})

test('the example is built from the range and the clock alone: the same input gives the same answer', () => {
  const now = Date.parse('2026-12-04T15:00:00+09:00')
  const range = getRecordRange('week', now)
  const first = tourSampleRecords(range, mates, now)
  const second = tourSampleRecords(range, mates, now)
  assert.deepEqual(first.totals, second.totals)
  assert.deepEqual(first.records.map(record => record.id), second.records.map(record => record.id))
})

test('today\'s example connection is over already, even early in the morning of a day that has begun', () => {
  const now = Date.parse('2026-12-04T10:00:00+09:00') // before the usual 19:10 slot
  const data = tourSampleRecords(getRecordRange('week', now), mates, now)
  assert.ok(data.records.every(record => record.endedAt <= now))
  assert.ok(data.records.some(record => connectionDayKey(record) === '2026-12-04'), 'today has a capsule')
})
