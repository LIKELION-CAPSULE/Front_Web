import test from 'node:test'
import assert from 'node:assert/strict'
import { durationParts, durationText } from '../src/shared/lib/format.ts'
import { recordDateRange } from '../src/features/reports/capsule-record.ts'

test('durationParts: 1분 미만 N초, 1시간 미만 N분, 1시간 이상 N시간 N분 (숫자·단위 분리)', () => {
  assert.deepEqual(durationParts(0), [{ value: '0', unit: '초' }])
  assert.deepEqual(durationParts(42), [{ value: '42', unit: '초' }])
  assert.deepEqual(durationParts(52 * 60 + 40), [{ value: '52', unit: '분' }])
  assert.deepEqual(durationParts(3600), [{ value: '1', unit: '시간' }])
  assert.deepEqual(durationParts(72 * 60 + 5), [{ value: '1', unit: '시간' }, { value: '12', unit: '분' }])
  assert.equal(durationText(72 * 60), '1시간 12분')
  assert.equal(durationText(Number.NaN), '0초')
})

test('recordDateRange: 한국 시간 「12월 3일 (목) · 오후 1:06 – 1:58」', () => {
  const at = (iso: string) => Date.parse(iso)
  assert.equal(recordDateRange(at('2026-12-03T13:06:00+09:00'), at('2026-12-03T13:58:00+09:00')), '12월 3일 (목) · 오후 1:06 – 1:58')
  assert.equal(recordDateRange(at('2026-12-03T11:50:00+09:00'), at('2026-12-03T12:20:00+09:00')), '12월 3일 (목) · 오전 11:50 – 오후 12:20')
  assert.equal(recordDateRange(at('2026-12-03T23:50:00+09:00'), at('2026-12-04T00:20:00+09:00')), '12월 3일 (목) · 오후 11:50 – 12월 4일 (금) 오전 12:20')
  assert.equal(recordDateRange(undefined, at('2026-12-03T13:58:00+09:00')), '12월 3일 (목) · 오후 1:58')
})
