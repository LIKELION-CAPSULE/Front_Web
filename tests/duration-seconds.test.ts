import assert from 'node:assert/strict'
import test from 'node:test'
import { duration, durationInMinutes } from '../src/shared/lib/format.ts'
import { recordAmountText, recordTime, recordTimeText } from '../src/features/reports/capsule-record.ts'

// 연결 시간은 초까지 (사용자 결정 2026-12-01): 줄들의 합과 합계가 눈으로 맞는다.
const CASES: [number, string][] = [
  [0, '0분'],
  [1, '1초'],
  [48, '48초'],
  [59, '59초'],
  [60, '1분'],
  [68, '1분 8초'],
  [174, '2분 54초'],
  [298, '4분 58초'],
  [540, '9분'],
  [3_599, '59분 59초'],
  [3_600, '1시간'],
  [3_605, '1시간 5초'],
  [3_660, '1시간 1분'],
  [3_930, '1시간 5분 30초'],
  [86_399, '23시간 59분 59초'],
  [360_000, '100시간'],
  [3_600_000 + 61, '1000시간 1분 1초'],
]

test('duration: 0인 단위는 생략하고 초까지 보인다', () => {
  for (const [seconds, expected] of CASES) assert.equal(duration(seconds), expected, `${seconds}초`)
})

test('duration: 음수·NaN·소수 초는 0 또는 내림으로 안전하게', () => {
  assert.equal(duration(-5), '0분')
  assert.equal(duration(Number.NaN), '0분')
  assert.equal(duration(Number.POSITIVE_INFINITY), '0분')
  assert.equal(duration(173.9), '2분 53초')
})

test('연결 줄(174·298·68초)과 합계(540초)가 눈으로 맞는다: 2분 54초 + 4분 58초 + 1분 8초 = 9분', () => {
  const lines = [174, 298, 68]
  assert.deepEqual(lines.map(duration), ['2분 54초', '4분 58초', '1분 8초'])
  const sum = lines.reduce((a, b) => a + b, 0)
  assert.equal(sum, 540)
  assert.equal(duration(sum), '9분')
  // 예전에는 2분 + 4분 + 1분 = 7분인데 합계는 9분이었다.
  assert.equal(lines.map(durationInMinutes).join(' + '), '2분 + 4분 + 1분')
})

test('durationInMinutes: 목표·기준 시간은 분까지만 (초를 넣지 않는다)', () => {
  assert.equal(durationInMinutes(59), '0분')
  assert.equal(durationInMinutes(174), '2분')
  assert.equal(durationInMinutes(540), '9분')
  assert.equal(durationInMinutes(3_930), '1시간 5분')
  assert.equal(durationInMinutes(18_000), '5시간')
})

test('연결 기록 카드의 시간(recordTime)은 duration과 같은 말로 숫자와 단위를 나눈다', () => {
  for (const [seconds, expected] of CASES) assert.equal(recordTimeText(seconds), expected, `${seconds}초`)
  assert.deepEqual(recordTime(122), [{ value: '2', unit: '분' }, { value: '2', unit: '초' }])
  assert.deepEqual(recordTime(0), [{ value: '0', unit: '분' }])
  assert.deepEqual(recordTime(3_930), [{ value: '1', unit: '시간' }, { value: '5', unit: '분' }, { value: '30', unit: '초' }])
})

test('다음 단계까지의 시간(recordAmountText)은 분 단위 그대로', () => {
  assert.equal(recordAmountText(42), '42초')
  assert.equal(recordAmountText(1_500), '25분')
  assert.equal(recordAmountText(7_920), '132분')
})
