import test from 'node:test'
import assert from 'node:assert/strict'
import { attendanceExpiry, LocalBetaStore, LOCAL_STORAGE_KEY, LOCAL_USER_ID } from '../src/features/local-demo/store.ts'
import { createLocalStorageScope, LOCAL_CACHE_PREFIX } from '../src/features/local-demo/storage.ts'
import { getRecordRange } from '../src/features/reports/record-period.ts'

function storage() {
  const map = new Map<string, string>()
  return { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => { map.set(key, value) }, removeItem: (key: string) => { map.delete(key) }, key: (index: number) => [...map.keys()][index] ?? null, get length() { return map.size } }
}
const now = () => Date.parse('2026-11-22T12:00:00+09:00')
const totals = (connectedSeconds: number, presentSeconds: number) => ({ connectedSeconds, presentSeconds, cameraOnSeconds: presentSeconds, pipSeconds: 0 })

test('local fixture starts with one isolated account, varied records and persistent conversation', () => {
  // The server before the attendance API (today's 1,500 already granted on reads); the attendance API case below.
  const store = new LocalBetaStore(storage(), now, 'credits')
  assert.equal(store.me().userId, LOCAL_USER_ID)
  assert.equal(store.data.recordPattern, 'steady')
  assert.ok(store.data.records.length >= 10)
  assert.ok(store.data.records.every(record => record.endedAt <= now()))
  assert.ok(new Set(store.data.records.map(record => record.studySeconds)).size > 1)
  assert.equal(store.data.messages.length, 1)
  assert.equal(store.data.wallet.attendance + store.data.wallet.invitation, 3500)
  // Under the attendance API (the default) today's 1,500 waits for the check-in.
  const api = new LocalBetaStore(storage(), now, 'attendance-api')
  assert.equal(api.data.wallet.attendance + api.data.wallet.invitation, 2000)
  assert.ok(api.checkInAttendance() !== 'already')
  assert.equal(api.data.wallet.attendance + api.data.wallet.invitation, 3500)
})
test('ending and reconnecting keeps the mate conversation, while refresh preserves the active session', () => {
  const disk = storage(), store = new LocalBetaStore(disk, now)
  const first = store.start()
  store.reply('request-1', '안녕')
  store.heartbeat(totals(60, 50))
  const reloaded = new LocalBetaStore(disk, now)
  assert.equal(reloaded.start().id, first.id)
  assert.equal(reloaded.data.active?.presentSeconds, 50)
  const report = reloaded.finish(totals(60, 50))
  assert.equal(report.connectionId, first.id)
  assert.equal(report.messageCount, 1)
  assert.equal(reloaded.data.records[0]?.cameraFocus, undefined)
  assert.notEqual(reloaded.start().id, first.id)
  assert.ok(reloaded.data.messages.some(message => message.text === '안녕'))
})
test('voice plus advanced costs 50 from attendance first and idempotent retries never charge twice', () => {
  const disk = storage(), store = new LocalBetaStore(disk, now)
  store.start(); store.data.wallet.attendance = 20; store.data.wallet.invitation = 100
  store.setSettings({ voice: true, advanced: true })
  store.reply('same-request', '안녕')
  assert.equal(store.data.wallet.attendance, 0)
  assert.equal(store.data.wallet.invitation, 70)
  assert.equal(store.data.wallet.usedToday, 50)
  const count = store.data.messages.length
  store.reply('same-request', '안녕')
  assert.equal(store.data.messages.length, count)
  const reloaded = new LocalBetaStore(disk, now)
  reloaded.reply('same-request', '안녕')
  assert.equal(reloaded.data.wallet.invitation, 70)
  assert.equal(reloaded.data.messages.length, count)
})
test('without credits an advanced turn is refused (409) and a voice turn comes as text only', () => {
  const store = new LocalBetaStore(storage(), now)
  store.reset('exhausted'); const { id } = store.start()
  assert.equal(store.reply('low-credit-advanced', '안녕', true), null, 'the transport answers 409 CREDIT_INSUFFICIENT')
  const basic = store.reply('low-credit', '안녕', false)
  assert.ok(basic?.content)
  assert.equal(basic?.charged, 0)
  assert.equal(store.data.wallet.usedToday, 0)
  assert.equal(store.data.active?.id, id)
  assert.equal(store.data.wallet.attendance + store.data.wallet.invitation, 0)
})
const seoul = (text: string) => Date.parse(`${text}+09:00`)

test('attendance credit goes at 05:00 the day after it was received (Seoul), whatever the machine time zone', () => {
  // The examples of the backend decision (2026-12-01).
  assert.equal(attendanceExpiry(seoul('2026-12-01T00:30:00')), seoul('2026-12-02T05:00:00'))
  assert.equal(attendanceExpiry(seoul('2026-11-30T23:00:00')), seoul('2026-12-01T05:00:00'))
  // The day of receiving decides (it begins at 00:00): 23:59 and 00:00 are a day apart, 04:59 and 05:00 are not.
  assert.equal(attendanceExpiry(seoul('2026-11-30T23:59:59')), seoul('2026-12-01T05:00:00'))
  assert.equal(attendanceExpiry(seoul('2026-12-01T00:00:00')), seoul('2026-12-02T05:00:00'))
  assert.equal(attendanceExpiry(seoul('2026-12-01T04:59:00')), seoul('2026-12-02T05:00:00'))
  assert.equal(attendanceExpiry(seoul('2026-12-01T05:00:00')), seoul('2026-12-02T05:00:00'))
  // Month and year ends.
  assert.equal(attendanceExpiry(seoul('2026-12-31T21:00:00')), seoul('2027-01-01T05:00:00'))
})

test('00:00–05:00: yesterday’s attendance credit is still there and today’s can be received beside it (attendance API)', () => {
  let clock = seoul('2026-12-02T00:30:00')
  const store = new LocalBetaStore(storage(), () => clock, 'attendance-api')
  const expiries = () => store.data.wallet.entries.filter(entry => entry.kind === 'expiration').length
  // 12/1's part (1,450 left after its uses) goes at 12/2 05:00; today (12/2) is not checked in yet.
  assert.equal(store.attendanceStatus().checkedToday, false)
  let credits = store.credits()
  assert.deepEqual([credits.attendanceRemaining, credits.todayRemaining, credits.attendanceExpiresAt], [1450, 3450, new Date(seoul('2026-12-02T05:00:00')).toISOString()])
  const seeded = expiries()

  // Checking in adds today's 1,500; 33 says the sooner expiry (yesterday's 05:00).
  assert.notEqual(store.checkInAttendance(), 'already')
  assert.equal(store.attendanceStatus().checkedToday, true)
  credits = store.credits()
  assert.deepEqual([credits.attendanceRemaining, credits.todayRemaining, credits.attendanceExpiresAt], [2950, 4950, new Date(seoul('2026-12-02T05:00:00')).toISOString()])

  // Spending takes the part that goes first (yesterday's), like the server.
  clock = seoul('2026-12-02T00:40:00')
  store.start()
  assert.equal(store.reply('overlap-advanced', '안녕', true)?.charged, 30)
  assert.equal(store.data.wallet.attendance, 2920)

  // 04:59 still both; 05:00 only yesterday's rest goes (1,420), today's stays until 12/3 05:00.
  clock = seoul('2026-12-02T04:59:59'); store.expireAttendance()
  assert.equal(store.data.wallet.attendance, 2920)
  assert.equal(expiries(), seeded)
  clock = seoul('2026-12-02T05:00:00'); store.expireAttendance()
  credits = store.credits()
  assert.deepEqual([credits.attendanceRemaining, credits.todayRemaining, credits.attendanceExpiresAt], [1500, 3500, new Date(seoul('2026-12-03T05:00:00')).toISOString()])
  assert.equal(expiries(), seeded + 1)
  assert.deepEqual([store.data.wallet.entries[0]?.description, store.data.wallet.entries[0]?.change, store.data.wallet.entries[0]?.balance], ['출석분 소멸', -1420, 3500])
  // A second check-in the same day is refused.
  assert.equal(store.checkInAttendance(), 'already')
})

test('a day after 05:00 shows no part of yesterday; with nothing left 33 says when today’s would go', () => {
  const store = new LocalBetaStore(storage(), () => seoul('2026-12-02T06:00:00'), 'attendance-api')
  const credits = store.credits()
  assert.deepEqual([credits.attendanceRemaining, credits.todayRemaining, credits.attendanceExpiresAt], [0, 2000, new Date(seoul('2026-12-03T05:00:00')).toISOString()])
  assert.equal(store.data.wallet.entries.find(entry => entry.kind === 'expiration')?.at, seoul('2026-12-02T05:00:00'), 'yesterday’s rest went at 05:00')
})

test('the server before the attendance API: 00:00 starts the day (use, grant), 05:00 takes yesterday’s rest', () => {
  let clock = seoul('2026-11-21T23:59:59')
  const store = new LocalBetaStore(storage(), () => clock, 'credits')
  store.data.wallet.attendance = 120; store.data.wallet.usedToday = 1380
  const expiries = () => store.data.wallet.entries.filter(entry => entry.kind === 'expiration').length
  const seeded = expiries()
  // The first summary of a fresh account says today's attendance was just granted (8 `/me`), once.
  assert.equal(store.credits().attendanceGrantedNow, true)
  assert.equal(store.credits().attendanceGrantedNow, false)
  // 00:00: a new day — today's use starts again and today's 1,500 is granted beside yesterday's 120 (until 05:00).
  clock += 1000; store.expireAttendance()
  assert.equal(store.data.wallet.attendance, 1620)
  assert.equal(store.data.wallet.invitation, 2000)
  assert.equal(store.data.wallet.usedToday, 0)
  assert.equal(expiries(), seeded)
  assert.equal(store.data.wallet.entries[0]?.description, '출석')
  assert.equal(store.credits().attendanceGrantedNow, true)
  assert.equal(store.credits().attendanceExpiresAt, new Date(seoul('2026-11-22T05:00:00')).toISOString())
  // 05:00: yesterday's 120 goes; nothing else changes, and once only.
  store.data.wallet.usedToday = 50
  clock = seoul('2026-11-22T05:00:00'); store.expireAttendance()
  assert.equal(store.data.wallet.attendance, 1500)
  assert.equal(store.data.wallet.usedToday, 50, 'today’s use is not reset at 05:00')
  assert.equal(expiries(), seeded + 1)
  assert.deepEqual([store.data.wallet.entries[0]?.description, store.data.wallet.entries[0]?.change], ['출석분 소멸', -120])
  store.expireAttendance()
  assert.equal(expiries(), seeded + 1)
  assert.equal(store.credits().attendanceExpiresAt, new Date(seoul('2026-11-23T05:00:00')).toISOString())
})
test('invitation (36) refuses own and unknown codes, takes one, and rewards only after a completed connection', () => {
  const store = new LocalBetaStore(storage(), now)
  assert.equal(store.enterReferral('LOCALCAPSULE'), 'REFERRAL_SELF')
  assert.equal(store.enterReferral('!'), 'REFERRAL_CODE_NOT_FOUND')
  assert.equal(store.enterReferral('friend1000'), null)
  assert.equal(store.data.wallet.invitation, 2000)
  assert.equal(store.enterReferral('CAPSULE2026'), 'REFERRAL_ALREADY_ENTERED')
  store.start(); store.finish(totals(60, 50)); store.rewardFirstConnection()
  assert.equal(store.data.wallet.invitation, 3000)
  assert.equal(store.data.wallet.entries[0]?.description, '친구 초대 · 초대 코드 보상')
})
test('the ledger is worded as the server writes it and its balances add up to the wallet', () => {
  // With today's attendance in the ledger (the server before the attendance API, or after the check-in).
  const store = new LocalBetaStore(storage(), now, 'credits')
  const entries = store.data.wallet.entries
  assert.equal(entries[0]?.balance, 3500)
  for (let index = 0; index < entries.length - 1; index++) assert.equal(entries[index]!.balance - entries[index]!.change, entries[index + 1]!.balance)
  assert.ok(entries.some(entry => entry.description === '고급 모드 · 채린'))
  assert.ok(entries.some(entry => entry.description === '보이스 대화 · 채린'))
  assert.ok(entries.some(entry => entry.description === '친구 초대 · 민지님 첫 연결'))
  store.start(); store.reply('r-1', '안녕', true, true)
  assert.equal(store.data.wallet.entries[0]?.description, '고급 모드 · 보이스 대화 · 채린')
})
test('reset clears only the mock account snapshots, preserves real credentials and does not resurrect history', () => {
  const disk = storage(), store = new LocalBetaStore(disk, now)
  const scoped = createLocalStorageScope(disk)
  scoped.setItem(`capsule-beta-cache:v1:${LOCAL_USER_ID}`, 'mock')
  scoped.setItem(`capsule-session:${LOCAL_USER_ID}:99`, 'mock')
  disk.setItem(`capsule-beta-cache:v1:${LOCAL_USER_ID}`, 'real-same-user-id')
  disk.setItem('capsule-beta-cache:v1:7', 'real-account')
  disk.setItem('user-setting', 'preserved')
  store.reset('empty')
  assert.equal(disk.getItem(`${LOCAL_CACHE_PREFIX}capsule-beta-cache:v1:${LOCAL_USER_ID}`), null)
  assert.equal(disk.getItem(`${LOCAL_CACHE_PREFIX}capsule-session:${LOCAL_USER_ID}:99`), null)
  assert.equal(disk.getItem(`capsule-beta-cache:v1:${LOCAL_USER_ID}`), 'real-same-user-id')
  assert.equal(disk.getItem('capsule-beta-cache:v1:7'), 'real-account')
  assert.equal(disk.getItem('user-setting'), 'preserved')
  assert.equal(new LocalBetaStore(disk, now).data.records.length, 0)
  assert.equal(new LocalBetaStore(disk, now).data.messages.length, 0)
})
test('inviter reward is idempotent and capped at ten completed invited friends', () => {
  const store = new LocalBetaStore(storage(), now)
  store.completeInvitedFriend('friend-3'); store.completeInvitedFriend('friend-3')
  assert.equal(store.data.invitation.invitedCount, 3)
  assert.equal(store.data.wallet.invitation, 3000)
  store.rewardFirstConnection()
  assert.equal(store.data.wallet.invitation, 3000)
  for (let n = 4; n <= 10; n++) store.completeInvitedFriend(`friend-${n}`)
  assert.equal(store.data.invitation.invitedCount, 10)
  assert.equal(store.data.invitation.rewardedCredits, 10000)
  assert.throws(() => store.completeInvitedFriend('eleventh'))
})
test('local profile and logout persist without storing passwords or a production token', () => {
  const disk = storage(), store = new LocalBetaStore(disk, now)
  store.data.details.aboutMe = '내 소개'; store.profile('새 닉네임'); store.logout()
  const reloaded = new LocalBetaStore(disk, now)
  assert.equal(reloaded.data.details.aboutMe, '내 소개')
  assert.equal(reloaded.data.nickname, '새 닉네임')
  assert.equal(reloaded.data.authenticated, false)
  assert.doesNotMatch(disk.getItem(LOCAL_STORAGE_KEY)!, /password|accessToken|refreshToken/)
})
test('unavailable or invalid storage still permits an in-memory local connection', () => {
  const disk = storage(); disk.setItem(LOCAL_STORAGE_KEY, '{bad json')
  const store = new LocalBetaStore(disk, now)
  assert.ok(store.start())
  const memory = new LocalBetaStore(null, now)
  memory.start(); assert.ok(memory.reply('memory', '안녕').content)
})
test('all legacy preferences and account caches use an isolated persistent storage view', () => {
  const disk = storage(), scoped = createLocalStorageScope(disk)
  disk.setItem('real-preference', 'untouched')
  scoped.setItem('real-preference', 'local-value'); scoped.setItem('local-only', 'yes')
  assert.equal(scoped.getItem('real-preference'), 'local-value')
  assert.equal(disk.getItem('real-preference'), 'untouched')
  assert.equal(scoped.getItem(LOCAL_STORAGE_KEY), null)
  assert.equal(scoped.length, 2)
  assert.equal(createLocalStorageScope(disk).getItem('local-only'), 'yes')
  scoped.clear()
  assert.equal(scoped.length, 0)
  assert.equal(disk.getItem('real-preference'), 'untouched')
  const memory = createLocalStorageScope(null)
  memory.setItem('key', 'value'); assert.equal(memory.getItem('key'), 'value')
})
test('pattern history is regenerated relative to today, so this week never goes stale', () => {
  const disk = storage()
  let clock = now()
  new LocalBetaStore(disk, () => clock).changed()
  clock += 10 * 86_400_000
  const later = new LocalBetaStore(disk, () => clock)
  const week = getRecordRange('week', clock)
  assert.ok(later.data.records.some(record => record.endedAt >= week.start && record.endedAt < week.end))
  assert.ok(later.data.records.every(record => record.endedAt <= clock))
})
test('legacy fixed fixture records are replaced by the pattern history', () => {
  const disk = storage(), store = new LocalBetaStore(disk, now)
  const legacy = { ...store.data.records[0]!, id: '991001', endedAt: now() - 400 * 86_400_000 }
  store.data.records = [legacy]; delete store.data.recordPattern; store.changed()
  const reloaded = new LocalBetaStore(disk, now)
  assert.equal(reloaded.data.recordPattern, 'steady')
  assert.ok(!reloaded.data.records.some(record => record.id === '991001'))
  assert.ok(reloaded.data.records.length > 1)
})
test('switching record patterns keeps locally finished connections and the empty scenario stays empty', () => {
  const disk = storage(), store = new LocalBetaStore(disk, now)
  store.start(); store.finish(totals(60, 50))
  const finished = store.data.records[0]!.id
  store.setRecordPattern('none')
  assert.deepEqual(store.data.records.map(record => record.id), [finished])
  assert.ok(!store.data.messages.some(message => message.id === 'local-history-1'))
  store.setRecordPattern('returning')
  const week = getRecordRange('week', now())
  assert.ok(store.data.records.some(record => record.id === finished))
  assert.ok(store.data.records.filter(record => record.id !== finished).every(record => record.endedAt < week.start))
  assert.equal(new LocalBetaStore(disk, now).data.recordPattern, 'returning')
  store.reset('empty')
  assert.equal(store.data.recordPattern, 'none')
  assert.equal(new LocalBetaStore(disk, now).data.records.length, 0)
})
test('22 CANCELLED (a cancelled pickup) leaves no record and pays no first-connection reward in the mock', () => {
  const store = new LocalBetaStore(storage(), now)
  store.reset('empty')
  assert.equal(store.enterReferral('friend1000'), null)
  const before = store.data.records.length, invitation = store.data.wallet.invitation
  store.start()
  const report = store.finish(totals(0, 0), 'CANCELLED')
  assert.equal(report.endType, 'CANCELLED')
  assert.equal(store.data.records.length, before)
  assert.equal(store.data.active, null)
  assert.equal(store.data.wallet.invitation, invitation)
  // The next real connection is recorded and rewarded as before.
  store.start(); store.finish(totals(60, 50))
  assert.equal(store.data.records.length, before + 1)
  assert.equal(store.data.wallet.invitation, invitation + 1000)
})
