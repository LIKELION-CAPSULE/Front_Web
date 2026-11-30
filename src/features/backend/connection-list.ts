import type { ConnectionListQuery } from '../../shared/api/types.ts'
import type { ConnectionPageView, RecordsConnectionView } from './records-adapters.ts'

/**
 * 54 끝난 연결 목록 (2026-12-01) for the screens: what to ask, how pages add up. Pure, so the tests import it directly;
 * the React side is use-connection-list.ts.
 *
 * A list is for one or more server mate ids (one persona may have two: 서도현 id 2 · 3; 내 기록 「전체」 is every launch
 * mate) and optionally one day. One id is asked by `mateId`; several are asked without it and the other mates' items
 * are left out here, so one cursor walks the whole list (never an item of a mate outside the scope, like 38's reads).
 */

/** Items per 54 page. */
export const CONNECTION_PAGE_SIZE = 20
/** A page whose items are all left out (other mates) is followed by the next one, at most this many pages per load. */
export const CONNECTION_PAGES_PER_LOAD = 3

export type ConnectionListScope = { serverIds: readonly number[]; date?: string }

/** The query of a scope (without the cursor) and which items it keeps. */
export function connectionListRequest(scope: ConnectionListScope): { query: ConnectionListQuery; keep: (item: RecordsConnectionView) => boolean } {
  const ids = new Set(scope.serverIds)
  return {
    query: { ...(ids.size === 1 ? { mateId: [...ids][0] } : {}), ...(scope.date ? { date: scope.date } : {}), size: CONNECTION_PAGE_SIZE },
    keep: item => ids.has(item.mateId),
  }
}

/** The list's key: the account, the home content version (an ended connection bumps it), the ids and the day. */
export function connectionListKey(userId: number | string, version: number | string, scope: ConnectionListScope) {
  return ['connections', userId, version, [...new Set(scope.serverIds)].sort((a, b) => a - b).join('+'), scope.date ?? 'all'].join('|')
}

/** The kept page (server-data-cache.ts) of a list at a cursor (null: the first page). */
export const connectionPageKey = (listKey: string, cursor: string | null) => `${listKey}|${cursor ?? 'first'}`

const startOf = (item: RecordsConnectionView) => item.startedAt ?? item.endedAt

/** The list so far plus newer items: each connection once (the newer answer wins), newest start first. */
export function mergeConnections(current: readonly RecordsConnectionView[], incoming: readonly RecordsConnectionView[]): RecordsConnectionView[] {
  const byId = new Map(current.map(item => [item.connectionId, item]))
  for (const item of incoming) byId.set(item.connectionId, item)
  return [...byId.values()].sort((a, b) => startOf(b) - startOf(a) || Number(b.connectionId) - Number(a.connectionId))
}

/**
 * Reads from `cursor` until a page keeps something, the list ends or `maxPages` were read. A cursor that does not move
 * (the same as the one asked) ends the list, so a server mistake never loops.
 */
export async function readConnectionPages(
  read: (cursor: string | null) => Promise<ConnectionPageView>,
  keep: (item: RecordsConnectionView) => boolean,
  cursor: string | null,
  maxPages = CONNECTION_PAGES_PER_LOAD,
): Promise<{ connections: RecordsConnectionView[]; nextCursor: string | null }> {
  const connections: RecordsConnectionView[] = []
  let next = cursor
  for (let page = 0; page < maxPages; page++) {
    const answer = await read(next)
    connections.push(...answer.connections.filter(keep))
    next = answer.nextCursor !== null && answer.nextCursor !== next ? answer.nextCursor : null
    if (connections.length > 0 || next === null) break
  }
  return { connections: mergeConnections([], connections), nextCursor: next }
}

/**
 * The pages of a list already kept in this page session, followed from the first one through their cursors (`cached`
 * reads one kept page). Null without a kept first page.
 */
export function keptConnectionPages(
  listKey: string,
  keep: (item: RecordsConnectionView) => boolean,
  cached: (pageKey: string) => ConnectionPageView | null,
): { connections: RecordsConnectionView[]; nextCursor: string | null; pages: number } | null {
  const first = cached(connectionPageKey(listKey, null))
  if (!first) return null
  let connections = mergeConnections([], first.connections.filter(keep))
  let next = first.nextCursor
  let pages = 1
  const seen = new Set<string>()
  while (next !== null) {
    // A cursor seen before (a server mistake) ends the list.
    if (seen.has(next)) return { connections, nextCursor: null, pages }
    const page = cached(connectionPageKey(listKey, next))
    if (!page) break
    seen.add(next)
    connections = mergeConnections(connections, page.connections.filter(keep))
    next = page.nextCursor
    pages++
  }
  return { connections, nextCursor: next, pages }
}
