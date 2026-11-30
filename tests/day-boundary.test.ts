import assert from 'node:assert/strict'
import test from 'node:test'
import { businessDay, DAY_START_HOUR, DAY_START_MS } from '../src/shared/lib/format.ts'

// The service day (2026-12-01 PM · backend): it begins at midnight Seoul time, no longer at 05:00.
const seoul = (text: string) => Date.parse(`${text}+09:00`)

test('the day begins at midnight Seoul time (DAY_START_HOUR 0)', () => {
  assert.equal(DAY_START_HOUR, 0)
  assert.equal(DAY_START_MS, 0)
})

test('businessDay: 23:59 is that day, 00:00 the next; 03:00, 04:59 and 05:00 stay in the new day', () => {
  assert.equal(businessDay(seoul('2026-11-30T23:59:59.999')), '2026-11-30')
  assert.equal(businessDay(seoul('2026-12-01T00:00:00')), '2026-12-01')
  assert.equal(businessDay(seoul('2026-12-01T00:00:01')), '2026-12-01')
  assert.equal(businessDay(seoul('2026-12-01T03:00:00')), '2026-12-01')
  assert.equal(businessDay(seoul('2026-12-01T04:59:59')), '2026-12-01')
  assert.equal(businessDay(seoul('2026-12-01T05:00:00')), '2026-12-01')
  assert.equal(businessDay(seoul('2026-12-01T12:00:00')), '2026-12-01')
})

test('businessDay crosses month and year ends at midnight, whatever the machine time zone', () => {
  assert.equal(businessDay(seoul('2026-12-31T23:59:00')), '2026-12-31')
  assert.equal(businessDay(seoul('2027-01-01T00:00:00')), '2027-01-01')
  assert.equal(businessDay(seoul('2028-02-28T23:59:00')), '2028-02-28')
  assert.equal(businessDay(seoul('2028-02-29T00:00:00')), '2028-02-29')
  // 15:00 UTC is Seoul midnight.
  assert.equal(businessDay(Date.parse('2026-11-30T14:59:59Z')), '2026-11-30')
  assert.equal(businessDay(Date.parse('2026-11-30T15:00:00Z')), '2026-12-01')
})
