import type { RecordsBucketView, RecordsConnectionView, RecordsView } from '../backend/records-adapters.ts'
import { periodDays, type RecordRange } from '../reports/record-period.ts'
import { businessDay } from '../../shared/lib/format.ts'
import { recordsScope, type RecordsData, type RecordsMate } from './records-source.ts'

/**
 * Example records for the service tour's 「내 기록」 step (user feedback 2026-12-01): an account with no record would
 * see the empty jar there and nothing to light, so while the tour shows this screen (`?tour=records`) and the real
 * answer holds no connection, the page draws these instead, marked 「예시」.
 *
 * - Nothing is read or written: the example is built on the spot from the range and the clock, and never goes through
 *   the server-data cache (use-server-data.ts), so leaving the tour shows the real (empty) screen at once.
 * - It is a 38 answer per mate (buckets, sums, the newest five), put through the page's own rules (`recordsScope`), so
 *   the board, the grid, the day list and the summary are drawn exactly as real data would be.
 * - Its mates and connection ids are made up (`SAMPLE_SERVER_ID_BASE`, `tour-sample-…`); no request ever uses them.
 *
 * Dependency-free (no React, no browser) so Node tests import it directly.
 */

/** Server ids of the example mates: far above any real id, and never sent anywhere. */
export const SAMPLE_SERVER_ID_BASE = 900_000_000
/** Ids of the example connections start with this; the page treats them as not openable. */
export const SAMPLE_CONNECTION_PREFIX = 'tour-sample-'
export const isSampleConnection = (id: string) => id.startsWith(SAMPLE_CONNECTION_PREFIX)

/** The example shows at most this many of the newest days of the range. */
const MAX_DAYS = 14
/** Start times (Seoul) by how far back a day is: all the time bands, evenings most. */
const STARTS = ['19:10', '13:30', '21:00', '07:20', '16:40'] as const
const SECOND_START = '09:00'
/** Today's connection that has not had its time yet ends this long before now. */
const TODAY_GAP_MS = 10 * 60_000
const SEOUL = '+09:00'

/** What the page needs to say 「예시」 on: the tour is on the records step and there is nothing real to show. */
export function wantsTourSample(input: {
  /** `?tour=` of the address. */
  tour: string | null
  /** The real screen is still reading or has failed: nothing is replaced then. */
  settled: boolean
  /** The real answer for this range: no mate met yet, or no connection of a minute or more in it. */
  empty: boolean
}): boolean {
  return input.tour === 'records' && input.settled && input.empty
}

/** Fewer days than this have begun in the range (early in a week or month): the example shows the range before it. */
const MIN_DAYS = 4

/**
 * The range the example is drawn for: this one, or the one before it (`previous`, null when there is none) when only
 * the first days of this one have begun, so the board is not a single capsule on a Monday.
 */
export function sampleRange(range: RecordRange, previous: RecordRange | null): RecordRange {
  const begun = periodDays(range).filter(day => day <= range.today).length
  return previous && previous.startDay !== range.startDay && begun < MIN_DAYS ? previous : range
}

/** The first two launch mates as the example's mates (none: no example). */
export function sampleMates(catalog: readonly { id: string; characterId: string; name: string }[]): RecordsMate[] {
  return catalog.slice(0, 2).map((mate, index) => ({
    id: mate.id, characterId: mate.characterId, name: mate.name, serverIds: [SAMPLE_SERVER_ID_BASE + index + 1],
  }))
}

type Sample = { mate: RecordsMate; startedAt: number; seconds: number }

/**
 * The example's connections (newest days of the range that have begun, a day skipped now and then, the two mates
 * taking turns and meeting on some days): only those already over at `now`.
 */
function sampleConnections(range: RecordRange, mates: readonly RecordsMate[], now: number): Sample[] {
  const days = periodDays(range).filter(day => day <= range.today).slice(-MAX_DAYS).reverse()
  const found: Sample[] = []
  days.forEach((day, back) => {
    // Every fourth day back is left empty, so the board has gaps like a real one (never today: it opens the board).
    if (back > 0 && back % 4 === 3) return
    const first = mates[back % mates.length]!
    const minutes = 35 + (back * 13) % 40
    const at = (clock: string) => Date.parse(`${day}T${clock}:00${SEOUL}`)
    found.push({ mate: first, startedAt: at(STARTS[back % STARTS.length]!), seconds: minutes * 60 + (back * 7) % 50 })
    if (mates.length > 1 && back % 3 === 1) found.push({ mate: mates[(back + 1) % mates.length]!, startedAt: at(SECOND_START), seconds: (25 + (back * 5) % 20) * 60 })
  })
  // Today's connection is moved back to end a few minutes ago when its usual time has not come yet (dropped when that
  // would be before midnight): the board always shows a day with a capsule on it.
  const todayStart = Date.parse(`${range.today}T00:00:00${SEOUL}`)
  return found.flatMap(item => {
    if (item.startedAt + item.seconds * 1000 <= now) return [item]
    if (item.startedAt < todayStart) return []
    const startedAt = now - item.seconds * 1000 - TODAY_GAP_MS
    return startedAt >= todayStart ? [{ ...item, startedAt }] : []
  })
}

/** Each mate's own 38 answer for the range, from its example connections. */
function sampleView(range: RecordRange, mate: RecordsMate, items: readonly Sample[]): RecordsView {
  const own = items.filter(item => item.mate === mate)
  const dayOf = (item: Sample) => businessDay(item.startedAt)
  const present = (item: Sample) => Math.round(item.seconds * 0.8)
  const buckets: RecordsBucketView[] = periodDays(range).map(key => {
    const day = own.filter(item => dayOf(item) === key)
    return {
      key,
      connectedSeconds: day.reduce((sum, item) => sum + item.seconds, 0),
      presentSeconds: day.reduce((sum, item) => sum + present(item), 0),
      connectionCount: day.length,
    }
  })
  const serverId = mate.serverIds[0]!
  const recent: RecordsConnectionView[] = own
    .slice()
    .sort((a, b) => b.startedAt + b.seconds * 1000 - (a.startedAt + a.seconds * 1000))
    .slice(0, 5)
    .map((item, index) => ({
      connectionId: `${SAMPLE_CONNECTION_PREFIX}${serverId}-${index}`,
      startedAt: item.startedAt, endedAt: item.startedAt + item.seconds * 1000,
      connectedSeconds: item.seconds, presentSeconds: present(item),
      mateId: serverId, mateName: mate.name,
    }))
  const connectedSeconds = own.reduce((sum, item) => sum + item.seconds, 0)
  const presentSeconds = own.reduce((sum, item) => sum + present(item), 0)
  return {
    from: range.startDay, to: range.endDay,
    totalConnectedSeconds: connectedSeconds, totalPresentSeconds: presentSeconds,
    connectedDays: buckets.filter(bucket => (bucket.connectionCount ?? 0) > 0).length,
    connectionCount: own.length,
    buckets,
    mates: [{ mateId: serverId, name: mate.name, connectedSeconds, presentSeconds, connectionCount: own.length, stage: null }],
    recent,
  }
}

/** The example answer for `range` (all mates): the same `RecordsData` a real read gives. */
export function tourSampleRecords(range: RecordRange, mates: readonly RecordsMate[], now: number): RecordsData {
  const items = sampleConnections(range, mates, now)
  return recordsScope(range, null, mates.map(mate => ({ mate, view: sampleView(range, mate, items) })))
}
