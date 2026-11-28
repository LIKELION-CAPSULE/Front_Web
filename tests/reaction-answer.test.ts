import assert from 'node:assert/strict'
import test from 'node:test'
import { reactionAnswer } from '../src/features/backend/reaction-answer.ts'
import { attendanceGrantFor, clearServerCredits, noteServerCredits, serverCreditsFor } from '../src/features/backend/server-credits.ts'

// use-session-sync's reaction path (API 19): `reactionAnswer(requestId)` is taken before the request, its result
// decides whether the answer is used at all, and only then is the line checked against the call's current state.

test('reaction answer: A starts a reaction, signs out, B signs in (/me), then A\'s answer lands — B keeps B\'s balance', () => {
  clearServerCredits()
  noteServerCredits({ todayRemaining: 3500, attendanceRemaining: 1500 }, 7) // A's /me
  const answered = reactionAnswer('req-A') // A's reaction starts
  clearServerCredits() // A signs out (DemoProvider clear)
  noteServerCredits({ todayRemaining: 900, attendanceRemaining: 0 }, 8) // B's /me
  // A's answer: its own request (so the caller goes on to find the call gone), but nothing reaches B's chips.
  assert.equal(answered({ requestId: 'req-A', credits: { todayRemaining: 3480, attendanceRemaining: 1480, attendanceGrantedNow: true } }), true)
  assert.deepEqual(serverCreditsFor(8), { todayRemaining: 900, attendanceRemaining: 0 })
  assert.equal(attendanceGrantFor(8), null)
  assert.equal(serverCreditsFor(7), null)
  clearServerCredits()
})

test('reaction answer: same account, the state moved on (the line is stale) — the charged balance still reaches the chips', () => {
  clearServerCredits()
  noteServerCredits({ todayRemaining: 3500, attendanceRemaining: 1500, inviteBalance: 2000 }, 7)
  const answered = reactionAnswer('req-1')
  // Meanwhile a newer state event bumped the call's revision: the hook drops the line after this, not the balance.
  assert.equal(answered({ requestId: 'req-1', credits: { todayRemaining: 3480, attendanceRemaining: 1480 } }), true)
  assert.deepEqual(serverCreditsFor(7), { todayRemaining: 3480, attendanceRemaining: 1480, inviteBalance: 2000 })
  clearServerCredits()
})

test('reaction answer: another request\'s answer is not used, and changes no balance', () => {
  clearServerCredits()
  noteServerCredits({ todayRemaining: 3500 }, 7)
  const answered = reactionAnswer('req-1')
  assert.equal(answered({ requestId: 'req-other', credits: { todayRemaining: 1 } }), false)
  assert.equal(answered({ credits: { todayRemaining: 1 } }), false)
  assert.equal(serverCreditsFor(7)?.todayRemaining, 3500)
  // Without tts (credits: null) the line is used and the balance stays.
  assert.equal(answered({ requestId: 'req-1', credits: null }), true)
  assert.equal(serverCreditsFor(7)?.todayRemaining, 3500)
  clearServerCredits()
})
