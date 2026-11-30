import assert from 'node:assert/strict'
import test from 'node:test'
import { ATTENDANCE_EXPIRY_FALLBACK, attendanceBarRatio, attendanceExpiryText, attendanceRemainingSeconds, callCreditsShort, groupCreditEntriesByDate } from '../src/features/credits/credit-utils.ts'
import type { BetaCreditEntry } from '../src/features/credits/beta-types.ts'

test('attendanceBarRatio computes and clamps ratio for 0, mid, max, over-max, negative, and non-finite values', () => {
  assert.equal(attendanceBarRatio(0), 0)
  assert.equal(attendanceBarRatio(750), 0.5)
  assert.equal(attendanceBarRatio(1500), 1)
  assert.equal(attendanceBarRatio(2400), 1)
  assert.equal(attendanceBarRatio(-120), 0)
  assert.equal(attendanceBarRatio(Number.NaN), 0)
  assert.equal(attendanceBarRatio(Number.POSITIVE_INFINITY), 0)
  assert.equal(attendanceBarRatio(500, 0), 0)
  assert.equal(attendanceBarRatio(500, -100), 0)
})

test('groupCreditEntriesByDate returns empty array for empty input', () => {
  assert.deepEqual(groupCreditEntriesByDate([]), [])
})

test('groupCreditEntriesByDate groups consecutive entries by Asia/Seoul date and formats Korean month/day headings', () => {
  // 2026-11-23 01:00 KST (UTC 2026-11-22 16:00)
  const day2Late = Date.UTC(2026, 10, 22, 16, 0, 0)
  // 2026-11-23 00:10 KST (UTC 2026-11-22 15:10)
  const day2Early = Date.UTC(2026, 10, 22, 15, 10, 0)
  // 2026-11-22 23:40 KST (UTC 2026-11-22 14:40)
  const day1Late = Date.UTC(2026, 10, 22, 14, 40, 0)

  const entries: BetaCreditEntry[] = [
    { id: '1', at: day2Late, description: '보이스 대화 · 채린', kind: 'use', change: -20, balance: 1180 },
    { id: '2', at: day2Early, description: '출석', kind: 'attendance', change: 1500, balance: 1200 },
    { id: '3', at: day1Late, description: '출석분 소멸', kind: 'expiration', change: -320, balance: 200 },
  ]

  const groups = groupCreditEntriesByDate(entries)
  assert.equal(groups.length, 2)
  assert.equal(groups[0]?.dateKey, '2026-11-23')
  assert.equal(groups[0]?.dateHeading, '11월 23일')
  assert.deepEqual(groups[0]?.entries.map((e) => e.id), ['1', '2'])
  assert.equal(groups[1]?.dateKey, '2026-11-22')
  assert.equal(groups[1]?.dateHeading, '11월 22일')
  assert.deepEqual(groups[1]?.entries.map((e) => e.id), ['3'])
})

test('callCreditsShort: only what the call really spends can run short (voice actually on, 고급 대화)', () => {
  // Free basic chat with the mate's voice off: never a warning, even with no credits.
  assert.equal(callCreditsShort({ voiceOn: false, advanced: false, balance: 0 }), false)
  assert.equal(callCreditsShort({ voiceOn: true, advanced: false, balance: 19 }), true)
  assert.equal(callCreditsShort({ voiceOn: true, advanced: false, balance: 20 }), false)
  assert.equal(callCreditsShort({ voiceOn: false, advanced: true, balance: 29 }), true)
  assert.equal(callCreditsShort({ voiceOn: true, advanced: true, balance: 49 }), true)
  assert.equal(callCreditsShort({ voiceOn: true, advanced: true, balance: 50 }), false)
  // The wallet not read yet: no warning.
  assert.equal(callCreditsShort({ voiceOn: true, advanced: true, balance: null }), false)
})

test('attendanceRemainingSeconds counts down only while attendance credit is above 0', () => {
  assert.equal(attendanceRemainingSeconds(1500, 10_000, 4_000), 6)
  assert.equal(attendanceRemainingSeconds(1500, 1_000, 4_000), 0)
  assert.equal(attendanceRemainingSeconds(0, 10_000, 4_000), null)
  assert.equal(attendanceRemainingSeconds(1500, null, 4_000), null)
})

test('attendanceExpiryText says the server’s attendanceExpiresAt in Seoul time: 오늘 · 내일 · a date, 오전/오후, 자정', () => {
  const seoul = (text: string) => Date.parse(`${text}+09:00`)
  // 01:00: yesterday's part goes at today's 05:00 (the soonest, 33). 06:00: today's goes at tomorrow's 05:00.
  assert.equal(attendanceExpiryText(seoul('2026-12-02T05:00:00'), seoul('2026-12-02T01:00:00')), '오늘 오전 5시에 사라져요')
  assert.equal(attendanceExpiryText(seoul('2026-12-03T05:00:00'), seoul('2026-12-02T06:00:00')), '내일 오전 5시에 사라져요')
  // The day changes at 00:00: from 23:59, tomorrow's 05:00 is 내일; from 00:00 it is 오늘.
  assert.equal(attendanceExpiryText(seoul('2026-12-02T05:00:00'), seoul('2026-12-01T23:59:00')), '내일 오전 5시에 사라져요')
  assert.equal(attendanceExpiryText(seoul('2026-12-02T05:00:00'), seoul('2026-12-02T00:00:00')), '오늘 오전 5시에 사라져요')
  // Whatever the server sends next: other times, a later date, midnight, the afternoon; the UTC form of 05:00 KST.
  assert.equal(attendanceExpiryText(seoul('2026-12-04T05:30:00'), seoul('2026-12-02T06:00:00')), '12월 4일 오전 5시 30분에 사라져요')
  assert.equal(attendanceExpiryText(seoul('2026-12-03T00:00:00'), seoul('2026-12-02T06:00:00')), '내일 자정에 사라져요')
  assert.equal(attendanceExpiryText(seoul('2026-12-02T12:00:00'), seoul('2026-12-02T06:00:00')), '오늘 오후 12시에 사라져요')
  assert.equal(attendanceExpiryText(Date.parse('2026-11-30T20:00:00Z'), seoul('2026-11-30T21:00:00')), '내일 오전 5시에 사라져요')
  // No time from the server.
  assert.equal(attendanceExpiryText(null, seoul('2026-12-02T06:00:00')), ATTENDANCE_EXPIRY_FALLBACK)
  assert.equal(attendanceExpiryText(Number.NaN, seoul('2026-12-02T06:00:00')), ATTENDANCE_EXPIRY_FALLBACK)
})
