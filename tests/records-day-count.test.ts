import assert from 'node:assert/strict'
import test from 'node:test'
import type { RecordsResponse } from '../src/shared/api/types.ts'
import { mergeRecords, records } from '../src/features/backend/records-adapters.ts'
import { buildCapsuleCalendar, capsuleDaySummary, capsuleTooltip, defaultCapsuleDay } from '../src/features/records/capsule-calendar.ts'
import { loadRecordsScope, type RecordsMate } from '../src/features/records/records-source.ts'
import { getRecordRange } from '../src/features/reports/record-period.ts'

// 내 기록: the number of connections of a day is shown only when it is exactly known. 38 gives a bucket's time, never its count.

const range = getRecordRange('week', Date.parse('2026-12-03T12:00:00+09:00')) // 월 11-30 … 일 12-06 (오늘: 목 12-03)
const chaerin: RecordsMate = { id: 'chaerin', characterId: '4', name: '채린', serverIds: [4] }
const dohyun: RecordsMate = { id: 'dohyun', characterId: '5', name: '서도현', serverIds: [5] }

const iso = (value: string) => new Date(`${value}+09:00`).toISOString()
/** A listed connection (38 `recent[]`) ending at `end` that lasted `minutes`. */
const recent = (id: number, mateId: number, end: string, minutes: number) => ({
  connectionId: id, mateId, mateName: mateId === 4 ? '채린' : '서도현', endedAt: iso(end), presentSeconds: 0, connectedSeconds: minutes * 60,
})
const day = (key: string, minutes: number, connectionCount?: number) => ({
  key, presentSeconds: 0, connectedSeconds: minutes * 60, ...(connectionCount !== undefined ? { connectionCount } : {}),
})
function answer(mateId: number, over: Partial<RecordsResponse> & Pick<RecordsResponse, 'connectionCount' | 'buckets'>): RecordsResponse {
  const buckets = over.buckets!
  const seconds = buckets.reduce((sum, bucket) => sum + (bucket.connectedSeconds ?? 0), 0)
  return {
    from: range.startDay, to: range.endDay, totalPresentSeconds: 0, totalConnectedSeconds: seconds,
    connectedDays: buckets.filter(bucket => (bucket.connectedSeconds ?? 0) > 0).length,
    mates: [{ mateId, name: mateId === 4 ? '채린' : '서도현', presentSeconds: 0, connectedSeconds: seconds, connectionCount: over.connectionCount!, stage: 1 }],
    recent: [],
    ...over,
  }
}
async function load(selected: RecordsMate | null, mates: readonly RecordsMate[], responses: Record<string, RecordsResponse>) {
  return loadRecordsScope(range, mates, selected, async mate => records(responses[mate.id]!))
}
const calendarOf = (data: Awaited<ReturnType<typeof load>>) => buildCapsuleCalendar(data.records, range, new Map(), data.connectionCounts)
const dayOf = (calendar: ReturnType<typeof calendarOf>, key: string) => calendar.days.find(item => item.key === key)!

test('재현(2026-11-30): 연결한 날이 하루뿐이면 서버 총 횟수(9회)를 쓴다 — 「그 밖의 연결 합계」 줄 수(1)를 세지 않는다', async () => {
  // 채린 6 (최근 2개는 목록에, 4개는 그 밖의 합계) + 서도현 3 (모두 목록에): 서버 총 9회, 한 날.
  const data = await load(null, [chaerin, dohyun], {
    chaerin: answer(4, {
      connectionCount: 6, buckets: [day('2026-11-30', 180)],
      recent: [recent(602, 4, '2026-11-30T21:00:00', 30), recent(601, 4, '2026-11-30T20:00:00', 30)],
    }),
    dohyun: answer(5, {
      connectionCount: 3, buckets: [day('2026-11-30', 90)],
      recent: [recent(703, 5, '2026-11-30T19:00:00', 30), recent(702, 5, '2026-11-30T18:00:00', 30), recent(701, 5, '2026-11-30T17:00:00', 30)],
    }),
  })
  assert.equal(data.totals.connectionCount, 9)
  assert.ok(data.records.some(item => item.id.startsWith('day:chaerin:')), '그 밖의 연결 합계 줄이 있다')
  const monday = dayOf(calendarOf(data), '2026-11-30')
  assert.equal(monday.connectionCount, 9)
  assert.equal(capsuleTooltip(monday), '11월 30일 · 함께한 시간 4시간 30분 · 9회 · 주로 낮')
  assert.equal(capsuleDaySummary(monday), '11월 30일 · 함께한 시간 4시간 30분 · 연결 9회')
})

test('날 기록(day:)이 섞인 날은 횟수를 모른다 — 시간만 보여 주고 추정 표기도 없다', async () => {
  // 11-30: 목록 1개 + 그 밖의 합계, 12-01: 목록 2개뿐. 두 날이라 총 횟수 규칙도 쓸 수 없다.
  const data = await load(chaerin, [chaerin], {
    chaerin: answer(4, {
      connectionCount: 5, buckets: [day('2026-11-30', 120), day('2026-12-01', 60)],
      recent: [recent(803, 4, '2026-12-01T21:00:00', 30), recent(802, 4, '2026-12-01T20:00:00', 30), recent(801, 4, '2026-11-30T21:00:00', 60)],
    }),
  })
  const calendar = calendarOf(data)
  const mixed = dayOf(calendar, '2026-11-30')
  assert.ok(mixed.sessions > 0, '기록은 있다')
  assert.equal(mixed.connectionCount, null)
  assert.equal(capsuleTooltip(mixed), '11월 30일 · 함께한 시간 2시간 · 주로 낮')
  assert.equal(capsuleDaySummary(mixed), '11월 30일 · 함께한 시간 2시간')
  // 실제 연결만 있는 날은 그대로 센다 (이 범위에서는 12-01 하루가 전부 목록에 있다).
  const listedOnly = dayOf(calendar, '2026-12-01')
  assert.equal(listedOnly.connectionCount, 2)
  assert.equal(capsuleTooltip(listedOnly), '12월 1일 · 함께한 시간 1시간 · 2회 · 저녁')
  assert.equal(capsuleDaySummary(listedOnly), '12월 1일 · 함께한 시간 1시간 · 연결 2회')
})

test('1분 미만으로 남은 시간은 줄이 안 만들어져도 횟수를 모르는 날로 본다', async () => {
  // 목록 1개(30분) + 버킷에 40초가 더 있다: 1분 미만이라 날 기록은 없지만 안 보이는 연결이 있다.
  const data = await load(chaerin, [chaerin], {
    chaerin: answer(4, {
      connectionCount: 2, buckets: [{ key: '2026-11-30', presentSeconds: 0, connectedSeconds: 1800 + 40 }, day('2026-12-01', 30)],
      recent: [recent(902, 4, '2026-12-01T20:00:00', 30), recent(901, 4, '2026-11-30T20:00:00', 30)],
    }),
  })
  assert.equal(data.records.some(item => item.id.startsWith('day:')), false)
  const calendar = calendarOf(data)
  assert.equal(dayOf(calendar, '2026-11-30').connectionCount, null)
  assert.equal(dayOf(calendar, '2026-12-01').connectionCount, 1, '다른 날은 영향이 없다')
})

test('목록의 합이 서버 총 횟수와 다르면(보이지 않는 연결이 있다) 목록에서 센 횟수를 쓰지 않는다', async () => {
  const buckets = [day('2026-11-30', 30), day('2026-12-01', 30)]
  const list = [recent(1002, 4, '2026-12-01T20:00:00', 30), recent(1001, 4, '2026-11-30T20:00:00', 30)]
  const hidden = calendarOf(await load(chaerin, [chaerin], { chaerin: answer(4, { connectionCount: 3, buckets, recent: list }) }))
  assert.deepEqual(hidden.days.map(item => item.connectionCount).slice(0, 2), [null, null], '총 3회인데 목록은 2개: 어느 날의 것인지 모른다')
  const whole = calendarOf(await load(chaerin, [chaerin], { chaerin: answer(4, { connectionCount: 2, buckets, recent: list }) }))
  assert.deepEqual(whole.days.map(item => item.connectionCount).slice(0, 2), [1, 1])
})

test('서버가 buckets[].connectionCount를 보내면 그 값을 쓴다 (day 기록이 섞여 있어도, 총 횟수 규칙보다 먼저)', async () => {
  const data = await load(chaerin, [chaerin], {
    chaerin: answer(4, {
      connectionCount: 8, buckets: [day('2026-11-30', 120, 5), day('2026-12-01', 60, 3), day('2026-12-02', 0, 0)],
      recent: [recent(1101, 4, '2026-12-01T20:00:00', 30)],
    }),
  })
  const calendar = calendarOf(data)
  assert.equal(dayOf(calendar, '2026-11-30').connectionCount, 5)
  assert.equal(dayOf(calendar, '2026-12-01').connectionCount, 3)
  assert.equal(capsuleTooltip(dayOf(calendar, '2026-11-30')), '11월 30일 · 함께한 시간 2시간 · 5회 · 낮')
})

test('buckets[].connectionCount: 잘못된 값은 버리고, 합칠 때는 모든 부분이 알 때만 더한다', () => {
  const view = records({ ...answer(4, { connectionCount: 0, buckets: [{ ...day('2026-11-30', 10, 2) }, { ...day('2026-12-01', 10), connectionCount: -1 }, { ...day('2026-12-02', 10), connectionCount: 1.5 }] }) })
  assert.deepEqual(view.buckets.map(bucket => bucket.connectionCount), [2, undefined, undefined])
  const other = records(answer(5, { connectionCount: 0, buckets: [day('2026-11-30', 10, 4), day('2026-12-01', 10, 1), day('2026-12-02', 10)] }))
  const merged = mergeRecords([view, other], { samePeriod: true })
  assert.deepEqual(merged.buckets.map(bucket => bucket.connectionCount), [6, undefined, undefined])
})

test('날짜별 횟수 규칙은 기록 없는 날을 바꾸지 않는다 (기록 없음 · 기본 선택 날짜)', async () => {
  const data = await load(chaerin, [chaerin], {
    chaerin: answer(4, { connectionCount: 1, buckets: [day('2026-11-30', 30)], recent: [recent(1201, 4, '2026-11-30T20:00:00', 30)] }),
  })
  const calendar = calendarOf(data)
  const empty = dayOf(calendar, '2026-12-01')
  assert.equal(empty.sessions, 0)
  assert.equal(empty.connectionCount, 0)
  assert.equal(empty.band, null)
  assert.equal(capsuleTooltip(empty), '12월 1일 · 기록 없음')
  assert.equal(capsuleDaySummary(empty), '12월 1일 · 이날은 기록이 없어요.')
  // 횟수를 모르는 날도 「기록 있음」이다: 기본 선택 날짜(가장 최근 기록 날)에서 빠지지 않는다.
  const unknown = buildCapsuleCalendar(data.records, range, new Map(), new Map())
  assert.equal(dayOf(unknown, '2026-11-30').connectionCount, null)
  assert.equal(dayOf(unknown, '2026-11-30').sessions, 1)
  assert.equal(dayOf(unknown, '2026-11-30').band, 'evening')
  assert.equal(defaultCapsuleDay(unknown.days.map(item => ({ ...item, isToday: false })))?.key, '2026-11-30', '횟수를 몰라도 기록이 있는 날')
})

test('서버 횟수가 없는 호출(실제 연결만)은 지금처럼 센다, day 기록이 있으면 모른다', async () => {
  const data = await load(chaerin, [chaerin], {
    chaerin: answer(4, {
      connectionCount: 3, buckets: [day('2026-11-30', 90)],
      recent: [recent(1302, 4, '2026-11-30T21:00:00', 30), recent(1301, 4, '2026-11-30T20:00:00', 30)],
    }),
  })
  // 지도 없이(데모·옛 호출) 만든 달력: 실제 연결 2개 + 그 밖의 합계 → 모른다.
  assert.equal(dayOf(buildCapsuleCalendar(data.records, range), '2026-11-30').connectionCount, null)
  // 실제 연결만 남기면 줄 수 = 횟수.
  const realOnly = buildCapsuleCalendar(data.records.filter(item => !item.id.startsWith('day:')), range)
  assert.equal(dayOf(realOnly, '2026-11-30').connectionCount, 2)
})
