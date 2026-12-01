import assert from 'node:assert/strict'
import test from 'node:test'
import { patternSessions } from '../src/features/local-demo/record-patterns.ts'

test('the shortOnly pattern keeps every short slot under a minute (the extra seconds only go on whole-minute slots)', () => {
  // Late in the day so every slot of today has ended; 2026-12-02 15:00 Asia/Seoul.
  const now = Date.UTC(2026, 11, 2, 6, 0, 0)
  const seconds = patternSessions('shortOnly', now).map((session) => session.seconds)
  const short = seconds.filter((value) => value < 120).sort((a, b) => a - b)
  assert.deepEqual(short, [24, 30, 30, 36, 42], '0.4 / 0.5 / 0.5 / 0.6 / 0.7 minutes, as written')
  assert.ok(seconds.every((value) => Number.isInteger(value)))
})

test('whole-minute slots still get their deterministic few seconds', () => {
  const now = Date.UTC(2026, 11, 2, 6, 0, 0)
  const sessions = patternSessions('shortOnly', now).filter((session) => session.seconds >= 60)
  assert.ok(sessions.length > 0)
  assert.ok(sessions.some((session) => session.seconds % 60 !== 0), 'seconds are not all whole minutes')
})
