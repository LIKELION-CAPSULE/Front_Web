import { useEffect } from 'react'
import { useBackend } from '@/features/backend/backend-context'
import { useDemo } from '@/features/demo/demo-context'
import { getRecords } from '@/features/backend/server-api'
import { mergeRecords, records } from '@/features/backend/records-adapters'
import { useServerData } from '@/features/backend/use-server-data'
import { isCurrentServerData } from '@/features/backend/server-data'
import { cachedServerData, sharedKeptRead } from '@/features/backend/server-data-cache'
import { api } from '@/shared/api/client'
import type { RecordRange } from '@/features/reports/record-period'
import { loadRecordsScope, recordsRequests, type RecordsData, type RecordsMate } from './records-source'

/** The read's key: the account, the home content version, the range and the filter (null: nothing to read yet). */
function recordsKey(userId: number | undefined, version: number | string, ready: boolean, range: RecordRange, mates: readonly RecordsMate[] | null, selected: RecordsMate | null) {
  return ready && userId && mates
    ? [userId, version, range.period, range.startDay, selected?.id ?? 'all', mates.map(mate => `${mate.id}=${mate.serverIds.join('+')}`).join(',')].join('|')
    : null
}

/** 38 for one range and filter: every request of the range, per server id of the filtered mates. */
function readRecords(range: RecordRange, mates: readonly RecordsMate[] | null, selected: RecordsMate | null) {
  const reads = recordsRequests(range)
  const read = async (mateId: number) =>
    mergeRecords(await Promise.all(reads.map(async request => records(await getRecords(api, { ...request, mateId })))))
  const readMate = async (mate: RecordsMate) => mergeRecords(await Promise.all(mate.serverIds.map(id => read(id))), { samePeriod: true })
  return loadRecordsScope(range, mates ?? [], selected, readMate)
}

/**
 * 38 for the records page's range and mate filter (records-source.ts). A filter change starts a new read; an answer
 * that arrives after the next change is dropped (use-server-data.ts). `current`: the data is this range and filter's —
 * otherwise it is the previous filter's, kept for the dimmed screen while this one loads or after it failed (its own
 * range and mate are in it), and its sums must not be shown as this filter's.
 *
 * Reads only launch mates (by `mateId`) — never an unfiltered `/records` call — so non-launch server entries can never
 * mix into 「전체」 totals, buckets or recent items. One persona with two server ids is read once per id.
 */
export function useRecordsData(range: RecordRange, mates: readonly RecordsMate[] | null, selected: RecordsMate | null) {
  const { status, homeContentVersion } = useBackend()
  const { state } = useDemo()
  const userId = state.profile.loggedIn ? state.profile.userId : undefined
  const key = recordsKey(userId, homeContentVersion, status === 'ready', range, mates, selected)
  const result = useServerData<RecordsData>(key, () => readRecords(range, mates, selected), userId === undefined ? null : String(userId))
  return { ...result, current: isCurrentServerData(result, key) }
}

/** Neighbour views read ahead at most this many at a time (the previous period, the other two periods). */
export const RECORDS_PREFETCH_MAX = 3

/**
 * Once the page shows (`enabled`), reads the views the user most likely opens next while the browser is idle — the
 * period before this one and the other periods' views — into the page-session cache (server-data-cache.ts), so that
 * switching shows them at once (user request 2026-11-29). At most `RECORDS_PREFETCH_MAX`, one after another; a view
 * already kept is skipped. Nothing is read for another account or before the filter chips are known.
 */
export function usePrefetchRecords(ranges: readonly RecordRange[], mates: readonly RecordsMate[] | null, selected: RecordsMate | null, enabled: boolean) {
  const { status, homeContentVersion } = useBackend()
  const { state } = useDemo()
  const userId = state.profile.loggedIn ? state.profile.userId : undefined
  const scope = userId === undefined ? null : String(userId)
  const targets = ranges.slice(0, RECORDS_PREFETCH_MAX)
    .map(range => ({ range, key: recordsKey(userId, homeContentVersion, status === 'ready', range, mates, selected) }))
    .filter((target): target is { range: RecordRange; key: string } => target.key !== null)
  const signature = targets.map(target => target.key).join('\n')
  useEffect(() => {
    if (!enabled || !signature) return
    let cancelled = false
    const run = async () => {
      for (const { range, key } of targets) {
        if (cancelled) return
        if (cachedServerData(scope, key)) continue
        // The page's own first read of this key has the same token, so opening the view meanwhile joins this request.
        await sharedKeptRead(scope, key, `${key}#0`, () => readRecords(range, mates, selected)).catch(() => undefined)
      }
    }
    const idle = globalThis as { requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void }
    if (typeof idle.requestIdleCallback === 'function') {
      const id = idle.requestIdleCallback(() => void run(), { timeout: 2500 })
      return () => { cancelled = true; idle.cancelIdleCallback?.(id) }
    }
    const timer = setTimeout(() => void run(), 800)
    return () => { cancelled = true; clearTimeout(timer) }
    // `signature` stands for the targets (their keys hold the range, the filter and the account).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, signature, scope])
}
