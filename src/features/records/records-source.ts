import type { StudyRecord } from '../demo/types.ts'
import type { RecordsRange, ReportResponse } from '../../shared/api/types.ts'
import { mergeRecords, type RecordsConnectionView, type RecordsView } from '../backend/records-adapters.ts'
import type { RecordRange } from '../reports/record-period.ts'
import { byConnectionStartDesc, connectionDayKey } from './connection-day.ts'
import { leavesCapsules } from '../mates/capsule-jar/capsule-floor-layout.ts'

/**
 * 38 내 기록 → what the records page draws. 38 gives sums, a bucket per day (a YEAR answer: per month, so the year is
 * read month by month to keep its days), per-mate sums and the newest five connections — not every connection. The board,
 * the calendar and the comment still take connection records. Since 2026-12-01 the server counts only connections of a
 * minute or more (`connectionCount`, `connectedDays`, `recent[]`; bucket counts too) while its time sums keep shorter ones.
 * So:
 *
 * - each day with time becomes one **day record** per mate (that day's bucket from the mate's own 38 answer);
 * - the newest five connections replace their day's record with the real connections (exact times, a record card that
 *   opens and links to the connection record); time of the day left over from older connections stays a day record —
 *   unless the bucket's own `connectionCount` says the listed ones are all of the day's counted connections (what is left
 *   is the time of connections under a minute, see `shortOnlyDays`).
 *
 * The day totals are always the server's buckets: a listed connection only takes its share of a bucket, never adds
 * time. 38 `recent[]` has no start yet (requested: `startedAt`, read when sent), and its end minus its connected time is
 * only an estimate — time cut off mid-connection is not connected time, so near the midnight day boundary the estimate can
 * fall on the next day while the server counted the connection on the day it began. A listed connection is therefore
 * shown on its (estimated) day only when that mate's bucket there still has room for it; otherwise its time stays in
 * the bucket's day record, on the day the server put it. Connections of other mates or outside the range add nothing.
 *
 * Day records start at noon of their day (38 has no time of day): they never open a record card, and the time-band
 * tint of those days is the day band. See docs in the report (`API wiring 1`).
 *
 * How many connections a day had is NOT in 38 (a bucket has time only; `recent[]` is the newest five). A day record is
 * a sum of several connections, so the number of records is not the number of connections: `connectionCounts` holds
 * only the days whose count is exactly known (see `exactConnectionCounts`); the screen hides the count of any other day.
 */

/** A launch mate on the records page, with its server mate id(s) (one persona may have two: 서진 id 2 · 3). */
export type RecordsMate = { id: string; characterId: string; name: string; serverIds: readonly number[] }

export type RecordsData = {
  /** The range and mate filter (`RecordsMate.id`, null: 전체) this answer is for. */
  range: RecordRange
  mateId: string | null
  /** Sums of the whole scope (all mates, or the chosen one). */
  totals: RecordsView
  /** Day records and real connections (the newest five of the scope), oldest first. */
  records: readonly StudyRecord[]
  /** Mates with time in this range. */
  matesInRange: number
  /** Each read mate's own 38 answer for the range (by mate id): the records comment speaks from these sums. */
  views: Readonly<Record<string, RecordsView>>
  /** Connections per day (`YYYY-MM-DD`), only for the days where the number is exactly known. */
  connectionCounts: ReadonlyMap<string, number>
  /** Days with time but only connections under a minute (the time is shown, the day has no record): `shortOnlyDays`. */
  shortDays: ReadonlyMap<string, { connectedSeconds: number; presentSeconds: number }>
}

/** The 38 reads for a range: one WEEK / MONTH read, or the started months of a year. */
export function recordsRequests(range: RecordRange): { range: RecordsRange; date: string }[] {
  if (range.period === 'week') return [{ range: 'WEEK', date: range.startDay }]
  if (range.period === 'month') return [{ range: 'MONTH', date: range.startDay }]
  const year = range.startDay.slice(0, 4)
  const months: { range: RecordsRange; date: string }[] = []
  for (let month = 1; month <= 12; month++) {
    const date = `${year}-${String(month).padStart(2, '0')}-01`
    if (date > range.today) break
    months.push({ range: 'MONTH', date: date < range.startDay ? range.startDay : date })
  }
  return months.length ? months : [{ range: 'MONTH', date: range.startDay }]
}

/** An empty 38 view for a range when the user has not met any launch mate yet. */
export function emptyRecordsView(range: RecordRange): RecordsView {
  return {
    from: range.startDay,
    to: range.endDay,
    totalPresentSeconds: 0,
    totalConnectedSeconds: 0,
    connectedDays: 0,
    connectionCount: 0,
    buckets: [],
    mates: [],
    recent: [],
  }
}

const NOON = 'T12:00:00+09:00'

function report(mate: RecordsMate | undefined, values: { connectionId?: number; startedAt: number; endedAt: number; connectedSeconds: number; presentSeconds: number }): ReportResponse {
  return {
    ...(values.connectionId ? { connectionId: values.connectionId } : {}),
    startedAt: new Date(values.startedAt).toISOString(), endedAt: new Date(values.endedAt).toISOString(),
    connectedSeconds: values.connectedSeconds, presentSeconds: values.presentSeconds,
    ...(mate ? { mate: { id: mate.serverIds[0], name: mate.name } } : {}),
  }
}

function record(id: string, mate: RecordsMate | undefined, startedAt: number, connectedSeconds: number, presentSeconds: number, connectionId?: number, endedAt = startedAt + connectedSeconds * 1000): StudyRecord {
  const characterId = mate?.characterId ?? ''
  return {
    id, roomId: characterId, characterIds: [characterId], tier: 'basic',
    ...(mate ? { roomName: mate.name, characterName: mate.name } : {}),
    serverReport: report(mate, { connectionId, startedAt, endedAt, connectedSeconds, presentSeconds }),
    // 38 `presentSeconds` = camera on and the face seen: the camera time of the records page.
    ...(presentSeconds > 0 ? { cameraFocus: { observedMs: presentSeconds * 1000, focusedMs: presentSeconds * 1000, returns: 0 } } : {}),
    startedAt, endedAt, studySeconds: connectedSeconds, focusSeconds: presentSeconds, awaySeconds: 0, returns: 0,
    completed: false, automatic: false,
  }
}

/**
 * A real connection (38 `recent[]`) as a record: its start is the server's when sent, else its end minus its connection
 * time (an estimate: see the module comment).
 */
export function connectionRecord(connection: RecordsConnectionView, mate: RecordsMate | undefined): StudyRecord {
  const startedAt = connection.startedAt ?? connection.endedAt - connection.connectedSeconds * 1000
  return record(connection.connectionId, mate, startedAt, connection.connectedSeconds, connection.presentSeconds, Number(connection.connectionId), connection.endedAt)
}

/** A record built from a day bucket (no single connection behind it): never opens a record card. */
export const isDayRecord = (value: Pick<StudyRecord, 'id'>) => value.id.startsWith('day:')

/** One second of slack for the server's rounding between a bucket and its connections. */
const ROUNDING_SECONDS = 1

type DayAllocation = {
  records: StudyRecord[]
  /** Real connections listed on each day (day key → number). */
  listed: Map<string, number>
  /** Days whose bucket time is not all explained by listed connections: connections of that day are not listed. */
  unlisted: Set<string>
}

function allocateDays(parts: readonly { mate: RecordsMate; view: RecordsView }[], recent: readonly StudyRecord[]): DayAllocation {
  const result: StudyRecord[] = []
  const listed = new Map<string, number>()
  const unlisted = new Set<string>()
  for (const { mate, view } of parts) {
    /** What is left of each day's bucket once its listed connections took their share. */
    const left = new Map(view.buckets.filter(bucket => bucket.key.length === 10).map(bucket => [bucket.key, { connected: bucket.connectedSeconds, present: bucket.presentSeconds, real: 0, count: bucket.connectionCount }]))
    for (const item of recent) {
      if (item.characterIds[0] !== mate.characterId) continue
      // Under a minute (「0분」, a start cancelled at once): no capsule, not listed (CAPSULE_COUNT.minSeconds).
      if (!leavesCapsules(item.studySeconds)) continue
      const day = left.get(connectionDayKey(item))
      // No bucket (another range) or no room for it there (the server counted it on another day): its time is in the
      // buckets already, so it is not shown on its own. One second of slack for the server's rounding.
      if (!day || item.studySeconds > day.connected + ROUNDING_SECONDS) continue
      day.connected = Math.max(0, day.connected - item.studySeconds)
      day.present = Math.max(0, day.present - item.focusSeconds)
      day.real++
      const dayKey = connectionDayKey(item)
      listed.set(dayKey, (listed.get(dayKey) ?? 0) + 1)
      result.push(item)
    }
    for (const [key, day] of left) {
      // Time the listed connections do not explain: connections of that day that are not listed (an older one, or one
      // under a minute). It decides whether the day's number of connections is known, even when it is too short to be shown.
      if (day.connected > ROUNDING_SECONDS) unlisted.add(key)
      // The day's time beyond its listed connections (older ones of the same day). Under a minute is not a capsule.
      if (!leavesCapsules(day.connected)) continue
      // The server counts only connections of a minute or more but keeps the shorter ones' time in the bucket: when the
      // listed connections are all the day's counted ones, what is left is the time of short connections, not a day record.
      if (day.count !== undefined && day.count - day.real <= 0) continue
      result.push(record(`day:${mate.id}:${key}`, mate, Date.parse(`${key}${NOON}`), day.connected, day.present))
    }
  }
  return { records: result.sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id)), listed, unlisted }
}

/**
 * Days with time but no connection of a minute or more (the server's `connectionCount` 0: only shorter ones, e.g. 30 s
 * and 41 s). Their time stays in the server's sums, but they are no connection day: no record, capsule or count. Only
 * when the answer says so (a bucket without `connectionCount` is not one).
 */
export function shortOnlyDays(totals: Pick<RecordsView, 'buckets'>): Map<string, { connectedSeconds: number; presentSeconds: number }> {
  return new Map(totals.buckets
    .filter(bucket => bucket.key.length === 10 && bucket.connectedSeconds > 0 && bucket.connectionCount === 0)
    .map(bucket => [bucket.key, { connectedSeconds: bucket.connectedSeconds, presentSeconds: bucket.presentSeconds }]))
}

/**
 * Day records of each mate's buckets, with the real connections put in their place (see the module comment).
 * `parts`: each mate's own 38 answer for the range; `recent`: the scope's newest connections (newest first).
 * The board's day totals are the buckets', whatever `recent` holds.
 */
export function boardRecords(parts: readonly { mate: RecordsMate; view: RecordsView }[], recent: readonly StudyRecord[]): StudyRecord[] {
  return allocateDays(parts, recent).records
}

/**
 * The days whose number of connections is exactly known (a day left out is not known: the screen shows its time alone).
 * In this order:
 * 1. the server's own count of that day, when it sends `buckets[].connectionCount`;
 * 2. the connected time of the whole scope is on one day: that day had all the scope's connections (`connectionCount`);
 * 3. every connection of the day is listed (no time left over, see `DayAllocation.unlisted`): the listed ones are all of
 *    them. A connection of 0 seconds leaves no time, so it cannot be seen this way; when every day of the scope is known
 *    only this way, the listed ones must add up to the server's total, otherwise something is hidden and none is shown.
 */
export function exactConnectionCounts(totals: RecordsView, { listed, unlisted }: Pick<DayAllocation, 'listed' | 'unlisted'>): Map<string, number> {
  const counts = new Map<string, number>()
  const days = totals.buckets.filter(bucket => bucket.key.length === 10 && bucket.connectedSeconds > 0)
  const onlyDay = days.length === 1 && totals.connectedDays === 1
  const derived = new Map<string, number>()
  for (const { key, connectionCount } of days) {
    const known = connectionCount !== undefined ? connectionCount : onlyDay ? totals.connectionCount : undefined
    if (known !== undefined) {
      // A day with time has at least one connection: 0 is not an answer.
      if (known > 0) counts.set(key, known)
    } else if (!unlisted.has(key) && listed.has(key)) {
      derived.set(key, listed.get(key)!)
    }
  }
  const everyDayDerived = days.length > 0 && derived.size === days.length
  if (everyDayDerived && [...derived.values()].reduce((sum, count) => sum + count, 0) !== totals.connectionCount) return counts
  for (const [key, count] of derived) counts.set(key, count)
  return counts
}

/**
 * Loads the records scope strictly from launch mates (never an unfiltered `/records` read without `mateId`), so
 * non-launch server mates (such as legacy test entries) can never leak into 「전체」 totals, buckets or recent items.
 */
export async function loadRecordsScope(
  range: RecordRange,
  mates: readonly RecordsMate[],
  selected: RecordsMate | null,
  readMate: (mate: RecordsMate) => Promise<RecordsView>,
): Promise<RecordsData> {
  const scopeMates = selected ? [selected] : mates
  const parts = await Promise.all(scopeMates.map(async mate => ({ mate, view: await readMate(mate) })))
  const totals = parts.length === 0
    ? emptyRecordsView(range)
    : parts.length === 1
      ? parts[0]!.view
      : mergeRecords(parts.map(part => part.view), { samePeriod: true })
  const mateOf = (serverId: number) => scopeMates.find(mate => mate.serverIds.includes(serverId))
  const recent = totals.recent
    .map(connection => {
      const mate = mateOf(connection.mateId)
      return mate ? connectionRecord(connection, mate) : null
    })
    .filter((item): item is StudyRecord => item !== null)
  const allocation = allocateDays(parts, recent)
  return {
    range,
    mateId: selected?.id ?? null,
    totals,
    records: allocation.records,
    connectionCounts: exactConnectionCounts(totals, allocation),
    shortDays: shortOnlyDays(totals),
    // A mate counts once there is a connection of a minute or more (the time sums also hold shorter ones).
    matesInRange: parts.filter(part => part.view.connectionCount > 0).length,
    views: Object.fromEntries(parts.map(part => [part.mate.id, part.view])),
  }
}

/**
 * The selected day's rows once 54 listed that day's connections (2026-12-01): every listed connection as a real
 * connection row (it opens its record card), and no day record (「이날 연결 합계」 · 「그 밖의 연결 합계」) — those
 * stood for the connections 38 does not list. `day`: the day's rows from 38 (`selectCapsuleDay`), kept as they are when
 * the list has nothing usable (not read yet, failed, or empty: then 38's view stays). A connection of 38's newest five
 * that 54 also lists is one row (54's, with the server's start); one 54 does not list stays only while more pages may
 * hold it (`complete` false). Connections of mates outside the scope, or under a minute, add nothing. Newest first.
 */
export function dayListRecords(
  day: { key: string; records: readonly StudyRecord[] },
  listed: readonly RecordsConnectionView[] | null,
  mateOf: (serverId: number) => RecordsMate | undefined,
  complete: boolean,
): readonly StudyRecord[] {
  if (!listed) return day.records
  const rows = listed.flatMap(connection => {
    const mate = mateOf(connection.mateId)
    if (!mate || !leavesCapsules(connection.connectedSeconds)) return []
    const record = connectionRecord(connection, mate)
    return connectionDayKey(record) === day.key ? [record] : []
  })
  if (!rows.length) return day.records
  const ids = new Set(rows.map(record => record.id))
  const extra = complete ? [] : day.records.filter(record => !isDayRecord(record) && !ids.has(record.id))
  return [...rows, ...extra].sort(byConnectionStartDesc)
}

/**
 * The record card of a board day the user selected (a day with connections): `show` once the selected day's rows hold a
 * real connection — 38's newest five, or 54's list of that day, so a day outside the newest five opens it too; `wait`
 * while 54 is still read for it; `drop` when that day has none to show (only its sums, the list failed, or another day is
 * selected now).
 */
export function dayCardOutcome({ cardKey, selected, listLoading }: {
  cardKey: string
  selected: { key: string; records: readonly Pick<StudyRecord, 'id'>[] } | null
  listLoading: boolean
}): 'show' | 'wait' | 'drop' {
  if (!selected || selected.key !== cardKey) return 'drop'
  if (selected.records.some(record => !isDayRecord(record))) return 'show'
  return listLoading ? 'wait' : 'drop'
}

/** The summary row of the records page from 38's sums. */
export function recordsSummary(totals: RecordsView, mates: number) {
  return {
    // No period in front (user decision 2026-11-29): the toolbar right above shows the period and its dates.
    primaryLabel: '함께한 시간',
    primarySeconds: totals.totalConnectedSeconds,
    cameraSeconds: totals.totalPresentSeconds,
    activeDays: totals.connectedDays,
    sessions: totals.connectionCount,
    mates,
  }
}
