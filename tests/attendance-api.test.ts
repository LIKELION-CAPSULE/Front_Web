import assert from 'node:assert/strict'
import test from 'node:test'
import { ATTENDANCE_SOURCE } from '../src/features/attendance/attendance-source.ts'
import { attendanceFromApi, postCheckIn } from '../src/features/attendance/attendance-service.ts'
import { ApiError } from '../src/shared/api/client.ts'
import { clearServerCredits, serverCreditsFor } from '../src/features/backend/server-credits.ts'
import { cachedServerData, clearServerDataCache, storeServerData } from '../src/features/backend/server-data-cache.ts'
import type { AttendanceCheckInResponse, AttendanceStatusResponse } from '../src/shared/api/types.ts'

/** 52 · 53 as deployed (OpenAPI 2026-11-29): the client unwraps ApiResponse, so these are the `data` parts. */
function server(options: { status: AttendanceStatusResponse; checkIn: AttendanceCheckInResponse | ApiError }) {
  const calls: string[] = []
  const client = {
    request: async <T,>(path: string, init?: { method?: string }): Promise<T> => {
      calls.push(`${init?.method ?? 'GET'} ${path}`)
      if (path === '/attendance/check-in' && init?.method === 'POST') {
        if (options.checkIn instanceof ApiError) throw options.checkIn
        return options.checkIn as T
      }
      if (path === '/attendance') return options.status as T
      throw new Error(`unexpected ${path}`)
    },
  }
  return { client, calls }
}

test('the attendance API is the source now (deployed 2026-11-29)', () => {
  assert.equal(ATTENDANCE_SOURCE, 'attendance-api')
})

test('201: today done, the day walked, and the chips take the response credits at once; 내 크레딧 reads again', async () => {
  clearServerCredits(); clearServerDataCache()
  storeServerData('7', 'credits:0', { kept: 'old balance' })
  storeServerData('7', 'credits-activity:0:ALL', { kept: 'old ledger' })
  storeServerData('7', 'referral:0', { kept: 'unrelated' })
  const { client } = server({
    status: { checkedToday: false, cycleDay: 4, cycleLength: 14, totalDays: 4, rewardPerDay: 1500 },
    checkIn: { granted: 1500, cycleDay: 5, credits: { todayRemaining: 3500, attendanceRemaining: 1500, inviteBalance: 2000, todayUsed: 0, invitedFriends: 2 } },
  })
  const result = await postCheckIn(client as never, 7, attendanceFromApi({ checkedToday: false, cycleDay: 4, cycleLength: 14 }))
  assert.deepEqual([result.credit, result.state.cycleDay, result.state.checkedToday, result.state.completed], [1500, 5, true, false])
  assert.equal(serverCreditsFor(7)?.todayRemaining, 3500)
  assert.equal(cachedServerData('7', 'credits:0'), null)
  assert.equal(cachedServerData('7', 'credits-activity:0:ALL'), null)
  assert.ok(cachedServerData('7', 'referral:0'), 'other kept views stay')
})

test('409 ALREADY_CHECKED_IN (the server still granted today on its first credit read): today done, no error, no amount', async () => {
  // GET after the 409 says today is in.
  const read = server({
    status: { checkedToday: true, cycleDay: 5, cycleLength: 14, totalDays: 5, rewardPerDay: 1500 },
    checkIn: new ApiError('오늘은 이미 출석했어요.', 409, 'ALREADY_CHECKED_IN'),
  })
  const result = await postCheckIn(read.client as never, 7, attendanceFromApi({ checkedToday: false, cycleDay: 4 }))
  assert.deepEqual([result.credit, result.state.cycleDay, result.state.checkedToday, result.state.pendingCredit], [0, 5, true, 0])
  assert.deepEqual(read.calls, ['POST /attendance/check-in', 'GET /attendance'])
  // GET disagrees (or fails): still shown as done, never as an error.
  const stale = server({ status: { checkedToday: false, cycleDay: 4 }, checkIn: new ApiError('', 409, 'ALREADY_CHECKED_IN') })
  const shown = await postCheckIn(stale.client as never, 7, attendanceFromApi({ checkedToday: false, cycleDay: 4 }))
  assert.deepEqual([shown.credit, shown.state.checkedToday], [0, true])
  const failing = { request: async (_path: string, init?: { method?: string }) => { throw init?.method === 'POST' ? new ApiError('', 409, 'ALREADY_CHECKED_IN') : new Error('offline') } }
  const fallback = await postCheckIn(failing as never, 7, attendanceFromApi({ checkedToday: false, cycleDay: 4 }))
  assert.deepEqual([fallback.credit, fallback.state.cycleDay, fallback.state.checkedToday], [0, 4, true])
})

test('409 ATTENDANCE_COMPLETED: the filled line, no error; a filled line never posts', async () => {
  const { client, calls } = server({
    status: { checkedToday: false, cycleDay: 14, cycleLength: 14, totalDays: 14, rewardPerDay: 1500 },
    checkIn: new ApiError('', 409, 'ATTENDANCE_COMPLETED'),
  })
  const result = await postCheckIn(client as never, 7, attendanceFromApi({ checkedToday: false, cycleDay: 13 }))
  assert.deepEqual([result.credit, result.state.cycleDay, result.state.completed], [0, 14, true])
  const again = await postCheckIn(client as never, 7, result.state)
  assert.deepEqual([again.credit, again.state.completed], [0, true])
  assert.equal(calls.filter(call => call.startsWith('POST')).length, 1)
})

test('other failures still fail (the hero shows its error and reads again)', async () => {
  const { client } = server({ status: { checkedToday: false, cycleDay: 4 }, checkIn: new ApiError('잠시 후 다시 시도해 주세요.', 500, 'INTERNAL_ERROR') })
  await assert.rejects(postCheckIn(client as never, 7, attendanceFromApi({ checkedToday: false, cycleDay: 4 })), ApiError)
})
