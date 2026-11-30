import assert from 'node:assert/strict'
import test from 'node:test'
import type { RecordsResponse } from '../src/shared/api/types.ts'
import { mergeRecords, records } from '../src/features/backend/records-adapters.ts'
import { buildCapsuleCalendar, capsuleDaySummary, capsuleTooltip, defaultCapsuleDay } from '../src/features/records/capsule-calendar.ts'
import { collectRecordsFacts } from '../src/features/records/mate-comment.ts'
import { isDayRecord, loadRecordsScope, shortOnlyDays, type RecordsMate } from '../src/features/records/records-source.ts'
import { getRecordRange } from '../src/features/reports/record-period.ts'

// Since 2026-12-01 the server counts only connections of a minute or more (connectionCount of the sums, the mates and every
// bucket; connectedDays; recent[]), while its time sums keep the shorter ones. A day with time but no such connection is no
// connection day: no 「이날 연결 합계」 row, no record, no count, not a 「함께한 날」.

const NOW = Date.parse('2026-12-01T12:00:00+09:00') // Tuesday: today
const range = getRecordRange('week', NOW) // 월 11-30 … 일 12-06
const chaerin: RecordsMate = { id: 'chaerin', characterId: '4', name: '채린', serverIds: [4] }
const dohyun: RecordsMate = { id: 'dohyun', characterId: '5', name: '서도현', serverIds: [5] }

const iso = (value: string) => new Date(`${value}+09:00`).toISOString()
type Bucket = { key: string; presentSeconds: number; connectedSeconds: number; connectionCount?: number }
const bucket = (key: string, seconds: number, connectionCount?: number): Bucket => ({
  key, presentSeconds: 0, connectedSeconds: seconds, ...(connectionCount !== undefined ? { connectionCount } : {}),
})
function answer(mateId: number, buckets: Bucket[], over: Partial<RecordsResponse> = {}): RecordsResponse {
  const counted = buckets.every(item => item.connectionCount !== undefined)
  const seconds = buckets.reduce((sum, item) => sum + item.connectedSeconds, 0)
  const count = buckets.reduce((sum, item) => sum + (item.connectionCount ?? 0), 0)
  return {
    from: range.startDay, to: range.endDay, totalPresentSeconds: 0, totalConnectedSeconds: seconds,
    connectedDays: counted ? buckets.filter(item => item.connectionCount! > 0).length : buckets.filter(item => item.connectedSeconds > 0).length,
    connectionCount: count,
    buckets: [...buckets, ...['2026-12-02', '2026-12-03'].map(key => bucket(key, 0, counted ? 0 : undefined))],
    mates: [{ mateId, name: mateId === 4 ? '채린' : '서도현', presentSeconds: 0, connectedSeconds: seconds, connectionCount: count, stage: 1 }],
    recent: [],
    ...over,
  }
}
const recent300 = { connectionId: 300, mateId: 4, mateName: '채린', endedAt: iso('2026-11-30T21:00:00'), presentSeconds: 0, connectedSeconds: 68 }
async function load(selected: RecordsMate | null, mates: readonly RecordsMate[], responses: Record<string, RecordsResponse>) {
  return loadRecordsScope(range, mates, selected, async mate => records(responses[mate.id]!))
}
const calendarOf = (data: Awaited<ReturnType<typeof load>>) => buildCapsuleCalendar(data.records, range, new Map(), data.connectionCounts, data.shortDays)
const dayOf = (calendar: ReturnType<typeof calendarOf>, key: string) => calendar.days.find(item => item.key === key)!

// 운영 확인(2026-12-01) 채린 이번 주: 11-30 1회/91초, 12-01 0회/71초(30초·41초 두 연결), connectedDays 1, recent #300(68초).
const chaerinWeek = () => answer(4, [bucket('2026-11-30', 91, 1), bucket('2026-12-01', 71, 0)], { recent: [recent300] })

test('짧은 연결만 있는 날(12-01, 0회/71초)에는 「이날 연결 합계」 날짜 기록이 없고, 11-30은 정상이다', async () => {
  const data = await load(chaerin, [chaerin], { chaerin: chaerinWeek() })
  assert.equal(data.totals.connectedDays, 1, '서버 connectedDays 그대로')
  assert.deepEqual(data.records.map(item => item.id), ['300'], '12-01 날짜 기록 없음, 11-30은 실제 연결 #300 하나 (23초 잔여는 연결이 아니다)')
  assert.equal(data.records.some(isDayRecord), false)
  assert.deepEqual([...data.shortDays], [['2026-12-01', { connectedSeconds: 71, presentSeconds: 0 }]])

  const calendar = calendarOf(data)
  const normal = dayOf(calendar, '2026-11-30')
  assert.equal(normal.sessions, 1)
  assert.equal(normal.connectionCount, 1)
  assert.equal(capsuleDaySummary(normal), '11월 30일 · 함께한 시간 1분 8초 · 연결 1회')

  // 12-01 (오늘): 기록 있음이 아니다 — 칸은 비어 있고(음영·시간대 색 없음), 고르면 함께한 시간만 보인다.
  const short = dayOf(calendar, '2026-12-01')
  assert.equal(short.isToday, true)
  assert.equal(short.sessions, 0)
  assert.equal(short.connectionSeconds, 0, '캡슐·기둥·칸 시간은 기록에서만 온다')
  assert.equal(short.level, 0)
  assert.equal(short.band, null)
  assert.equal(short.connectionCount, 0)
  assert.equal(short.shortSeconds, 71)
  assert.equal(capsuleDaySummary(short), '12월 1일 · 오늘 · 함께한 시간 1분 11초')
  assert.equal(capsuleTooltip(short), '12월 1일 (오늘) · 기록 없음')
  // 오늘이 기본 선택 날짜다(기록 있는 날 규칙과 무관하게 오늘): 연결 줄·횟수 없이 시간만 보인다.
  assert.equal(defaultCapsuleDay(calendar.days)?.key, '2026-12-01')
  assert.equal(defaultCapsuleDay(calendar.days.map(item => ({ ...item, isToday: false })))?.key, '2026-11-30', '오늘이 아니면 기록 있는 마지막 날')
  assert.equal(dayOf(calendar, '2026-12-02').shortSeconds, 0)
})

test('connectionCount가 없는 옛 응답은 이전 동작 그대로 (1분 이상 남은 시간은 날짜 기록)', async () => {
  const old = answer(4, [bucket('2026-11-30', 91), bucket('2026-12-01', 71)], { recent: [recent300] })
  const data = await load(chaerin, [chaerin], { chaerin: old })
  assert.deepEqual(data.records.map(item => item.id), ['300', 'day:chaerin:2026-12-01'])
  assert.equal(data.shortDays.size, 0)
  assert.equal(dayOf(calendarOf(data), '2026-12-01').sessions, 1)
})

test('버킷 횟수가 남아 있으면(목록에 없는 연결이 더 있다) 남은 시간은 날짜 기록으로 남는다', async () => {
  // 11-30: 서버 3회 / 목록에는 #300(68초) 하나 → 남은 2회의 시간이 「그 밖의 연결 합계」. 12-01: 목록 밖 1회 62초.
  const data = await load(chaerin, [chaerin], {
    chaerin: answer(4, [bucket('2026-11-30', 68 + 3600, 3), bucket('2026-12-01', 62, 1)], { recent: [recent300] }),
  })
  assert.deepEqual(data.records.map(item => [item.id, item.studySeconds]), [['day:chaerin:2026-11-30', 3600], ['300', 68], ['day:chaerin:2026-12-01', 62]])
  assert.equal(data.shortDays.size, 0)
})

test('전체의 「함께한 날」은 연결이 있는 날(connectionCount > 0)의 합집합이다 — 시간만 있는 날은 세지 않는다', async () => {
  // 서도현은 12-01에 짧은 연결 하나(50초)뿐: 서버 connectedDays 0. 채린은 11-30 한 날.
  const dohyunWeek = answer(5, [bucket('2026-11-30', 0, 0), bucket('2026-12-01', 50, 0)])
  assert.equal(dohyunWeek.connectedDays, 0)
  const all = await load(null, [chaerin, dohyun], { chaerin: chaerinWeek(), dohyun: dohyunWeek })
  assert.equal(all.totals.connectedDays, 1, '시간이 있는 날(2일)이 아니라 연결이 있는 날(11-30 하루)')
  assert.equal(all.totals.connectionCount, 1)
  assert.equal(all.shortDays.get('2026-12-01')?.connectedSeconds, 121, '두 메이트의 짧은 시간 합')
  assert.equal(all.matesInRange, 1, '짧은 연결뿐인 메이트는 함께한 메이트가 아니다')
  assert.equal(all.records.some(isDayRecord), false)
  // 메이트 하나만 볼 때는 서버 connectedDays 그대로.
  assert.equal((await load(dohyun, [chaerin, dohyun], { chaerin: chaerinWeek(), dohyun: dohyunWeek })).totals.connectedDays, 0)

  // 두 서버 id(한 메이트)와 mergeRecords: 날짜별 횟수로 합집합을 센다.
  const merged = mergeRecords([records(chaerinWeek()), records(dohyunWeek)], { samePeriod: true })
  assert.equal(merged.connectedDays, 1)
  // 횟수 없는 옛 응답은 시간 있는 날로 센다(이전 동작).
  const oldMerged = mergeRecords([
    records(answer(4, [bucket('2026-11-30', 91)])),
    records(answer(5, [bucket('2026-12-01', 50)])),
  ], { samePeriod: true })
  assert.equal(oldMerged.connectedDays, 2)
})

test('메이트 한 마디의 활동한 날(연속 포함)도 짧은 연결만 있는 날은 세지 않는다', () => {
  const view = records(chaerinWeek())
  const facts = collectRecordsFacts({ range, offset: 0, view, met: true, firstMetAt: Date.parse('2026-11-01T12:00:00+09:00') })
  assert.deepEqual(facts.keys.active, ['2026-11-30'])
  assert.equal(facts.activeDays, 1)
  assert.equal(facts.sessions, 1)
  assert.equal(facts.streakDays, 0, '12-01에 연결이 없어 오늘/어제 연속이 아니다') // 어제(11-30)는 있으나 오늘이 아니라 이어진 하루
  const old = collectRecordsFacts({ range, offset: 0, view: records(answer(4, [bucket('2026-11-30', 91), bucket('2026-12-01', 71)])), met: true, firstMetAt: null })
  assert.deepEqual(old.keys.active, ['2026-11-30', '2026-12-01'], '옛 응답: 시간 있는 날')
})

test('shortOnlyDays: 횟수가 0이라고 말한 날만 (횟수 필드가 없는 버킷은 아니다)', () => {
  assert.equal(shortOnlyDays(records(answer(4, [bucket('2026-12-01', 40)]))).size, 0)
  assert.equal(shortOnlyDays(records(answer(4, [bucket('2026-12-01', 40, 0), bucket('2026-11-30', 0, 0), bucket('2026-11-29', 90, 1)]))).size, 1)
})
