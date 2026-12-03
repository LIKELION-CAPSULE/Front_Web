import assert from 'node:assert/strict'
import test from 'node:test'
import { attendanceGrantFor, clearServerCredits, noteServerCredits, serverCreditsAge, serverCreditsFor, serverCreditsWriter, takeAttendanceGrant } from '../src/features/backend/server-credits.ts'

test('server credits: /me starts the account, later responses refresh it, another account or sign-out never sees it', () => {
  clearServerCredits()
  // Inside a connection, before any account is known: nothing to refresh.
  noteServerCredits({ todayRemaining: 10 })
  assert.equal(serverCreditsFor(7), null)

  // 8 /me (with the account) → the header balance.
  noteServerCredits({ todayRemaining: 3500, attendanceRemaining: 1500, inviteBalance: 2000 }, 7)
  assert.equal(serverCreditsFor(7)?.todayRemaining, 3500)
  assert.ok(serverCreditsAge(7) < 1000)

  // 20 · 28 after a 고급 turn (no account given): the same account, merged.
  noteServerCredits({ todayRemaining: 3470, attendanceRemaining: 1470 })
  assert.deepEqual(serverCreditsFor(7), { todayRemaining: 3470, attendanceRemaining: 1470, inviteBalance: 2000 })

  // A summary without a usable balance changes nothing (19 without tts answers credits: null).
  noteServerCredits(null)
  noteServerCredits({ low: true })
  noteServerCredits({ todayRemaining: Number.NaN })
  assert.equal(serverCreditsFor(7)?.todayRemaining, 3470)

  // Another account never reads it; a new /me for it replaces the entry (nothing carried over).
  assert.equal(serverCreditsFor(8), null)
  noteServerCredits({ todayRemaining: 100 }, 8)
  assert.deepEqual(serverCreditsFor(8), { todayRemaining: 100 })
  assert.equal(serverCreditsFor(7), null)
  assert.equal(serverCreditsAge(7), Number.POSITIVE_INFINITY)

  // Sign-out.
  clearServerCredits()
  assert.equal(serverCreditsFor(8), null)
  noteServerCredits({ todayRemaining: 5 })
  assert.equal(serverCreditsFor(8), null)
})

test('attendance grant: a response saying today was just granted is kept once for the home button, per account', () => {
  clearServerCredits()
  noteServerCredits({ todayRemaining: 3500, attendanceRemaining: 1500, attendanceGrantedNow: true }, 7)
  // The flag is not part of the kept summary.
  assert.equal(serverCreditsFor(7)?.attendanceGrantedNow, undefined)
  assert.equal(attendanceGrantFor(7)?.amount, 1500)
  assert.equal(attendanceGrantFor(8), null)
  // Later responses without the flag keep it; it is handed over once.
  noteServerCredits({ todayRemaining: 3470, attendanceRemaining: 1470 })
  assert.equal(takeAttendanceGrant(7)?.amount, 1500)
  assert.equal(takeAttendanceGrant(7), null)
  // A past business day's grant is not today's.
  noteServerCredits({ todayRemaining: 1500, attendanceGrantedNow: true }, 7)
  assert.equal(attendanceGrantFor(7, Date.now() + 2 * 86_400_000), null)
  // Another account or sign-out drops it.
  noteServerCredits({ todayRemaining: 10 }, 8)
  assert.equal(attendanceGrantFor(7), null)
  clearServerCredits()
})

test('server credits: a call reaction sent by A that lands after B signed in never shows on B (balance or attendance)', () => {
  clearServerCredits()
  // A is signed in and in a call; the reaction (19, tts) leaves with a writer taken at its start.
  noteServerCredits({ todayRemaining: 3500, attendanceRemaining: 1500 }, 7)
  const reactionOfA = serverCreditsWriter()
  // A signs out (DemoProvider clear), B signs in and /me starts B's entry.
  clearServerCredits()
  noteServerCredits({ todayRemaining: 900, attendanceRemaining: 0, inviteBalance: 900 }, 8)
  // A's answer arrives late — before the fix it became B's chip balance and attendance grant.
  assert.equal(reactionOfA({ todayRemaining: 3480, attendanceRemaining: 1480, attendanceGrantedNow: true }), false)
  assert.deepEqual(serverCreditsFor(8), { todayRemaining: 900, attendanceRemaining: 0, inviteBalance: 900 })
  assert.equal(serverCreditsFor(7), null)
  assert.equal(attendanceGrantFor(8), null)
  assert.equal(attendanceGrantFor(7), null)
  // Nor with A's id passed along: it must not put A's entry back either.
  const refreshOfB = serverCreditsWriter()
  clearServerCredits()
  assert.equal(refreshOfB({ todayRemaining: 1 }, 8), false)
  assert.equal(serverCreditsFor(8), null)
  clearServerCredits()
})

test('server credits: a clear with nothing kept still retires the writers taken before it', () => {
  clearServerCredits()
  const early = serverCreditsWriter()
  clearServerCredits()
  noteServerCredits({ todayRemaining: 50 }, 8)
  assert.equal(early({ todayRemaining: 3000 }, 7), false)
  assert.deepEqual(serverCreditsFor(8), { todayRemaining: 50 })
  clearServerCredits()
})

test('server credits: during a normal call, reaction answers still refresh the chips (merged, grant kept)', () => {
  clearServerCredits()
  noteServerCredits({ todayRemaining: 3500, attendanceRemaining: 1500, inviteBalance: 2000 }, 7)
  const reaction = serverCreditsWriter()
  assert.equal(reaction({ todayRemaining: 3480, attendanceRemaining: 1480 }), true)
  assert.deepEqual(serverCreditsFor(7), { todayRemaining: 3480, attendanceRemaining: 1480, inviteBalance: 2000 })
  // Two in flight at once on the same account: both land.
  const first = serverCreditsWriter()
  const second = serverCreditsWriter()
  assert.equal(second({ todayRemaining: 3460 }), true)
  assert.equal(first({ todayRemaining: 3440, attendanceGrantedNow: true }), true)
  assert.equal(serverCreditsFor(7)?.todayRemaining, 3440)
  assert.equal(attendanceGrantFor(7)?.amount, 1500)
  clearServerCredits()
})

// Production bug (review 2026-12-02): the record page's 「크레딧 소진 → 친구 초대」 notice read `backend.wallet`, a local
// preview's (null in production), so it never showed there. It reads the server summary now.
test('credits exhausted: only the server balance at 0 says so; no summary yet is not exhausted', async () => {
  const { creditsExhausted } = await import('../src/features/backend/server-credits.ts')
  clearServerCredits()
  // Production: no local wallet; the server says 0 left.
  const productionWallet = null as { attendance: number; invitation: number } | null
  assert.equal(Boolean(productionWallet && productionWallet.attendance + productionWallet.invitation <= 0), false)
  noteServerCredits({ todayRemaining: 0, attendanceRemaining: 0, inviteBalance: 0 }, 7)
  assert.equal(creditsExhausted(serverCreditsFor(7)), true)
  noteServerCredits({ todayRemaining: 20 })
  assert.equal(creditsExhausted(serverCreditsFor(7)), false)
  assert.equal(creditsExhausted(serverCreditsFor(8)), false)
  assert.equal(creditsExhausted(null), false)
  assert.equal(creditsExhausted({ todayRemaining: Number.NaN }), false)
  clearServerCredits()
})

test('409 CREDIT_INSUFFICIENT: the balance shown is replaced by detail.credits at once and by 33 when it is read; a failed read or a gone account changes nothing more', async () => {
  const { refreshServerCreditsAfterShortage } = await import('../src/features/backend/server-credits.ts')
  clearServerCredits()
  noteServerCredits({ todayRemaining: 3500, attendanceRemaining: 3500, inviteBalance: 0 }, 9)
  // The server's number goes in before the read lands; the read then brings the whole summary.
  let resolve!: (value: { todayRemaining: number; attendanceRemaining: number; inviteBalance: number }) => void
  const pending = refreshServerCreditsAfterShortage(10, () => new Promise((done) => { resolve = done }))
  assert.equal(serverCreditsFor(9)?.todayRemaining, 10)
  resolve({ todayRemaining: 12, attendanceRemaining: 2, inviteBalance: 10 })
  await pending
  assert.deepEqual(serverCreditsFor(9), { todayRemaining: 12, attendanceRemaining: 2, inviteBalance: 10 })
  // No number in the 409: only the read. A failed read keeps what is there.
  await refreshServerCreditsAfterShortage(null, () => Promise.reject(new Error('offline')))
  assert.equal(serverCreditsFor(9)?.todayRemaining, 12)
  await refreshServerCreditsAfterShortage(null, () => Promise.resolve({ todayRemaining: 5 }))
  assert.equal(serverCreditsFor(9)?.todayRemaining, 5)
  // The account went before the read came back: it is not written to the next one.
  const late = refreshServerCreditsAfterShortage(7, () => new Promise((done) => setTimeout(() => done({ todayRemaining: 7 }), 5)))
  clearServerCredits()
  noteServerCredits({ todayRemaining: 900 }, 4)
  await late
  assert.equal(serverCreditsFor(4)?.todayRemaining, 900)
})
