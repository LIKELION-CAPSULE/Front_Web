import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useBackend } from '@/features/backend/backend-context'
import { useDemo } from '@/features/demo/demo-context'
import { getConnections } from '@/features/backend/server-api'
import { connectionPage, type ConnectionPageView, type RecordsConnectionView } from '@/features/backend/records-adapters'
import { cachedServerData, SERVER_DATA_CACHE, sharedKeptRead } from '@/features/backend/server-data-cache'
import { api } from '@/shared/api/client'
import {
  connectionListKey,
  connectionListRequest,
  connectionPageKey,
  keptConnectionPages,
  mergeConnections,
  readConnectionPages,
  type ConnectionListScope,
} from './connection-list'

export type ConnectionListStatus = 'loading' | 'ready' | 'error'

type ListState = {
  key: string | null
  items: readonly RecordsConnectionView[]
  nextCursor: string | null
  /** The first page. */
  status: ConnectionListStatus
  /** The next page (`loadMore`). */
  more: 'idle' | 'loading' | 'error'
  /** Rows the last `loadMore` added (for the screen reader line), null before any. */
  added: number | null
  attempt: number
  /** Pages shown (a refreshed first page keeps the ones after it). */
  pages: number
}

const EMPTY: readonly RecordsConnectionView[] = []

/** The kept pages of a key (server-data-cache.ts), as the list's first state. */
function initialState(key: string | null, scope: string | null, scopeValue: ConnectionListScope | null): ListState {
  const base: ListState = { key, items: EMPTY, nextCursor: null, status: 'loading', more: 'idle', added: null, attempt: 0, pages: 0 }
  if (key === null || !scopeValue) return base
  const kept = keptConnectionPages(key, connectionListRequest(scopeValue).keep, pageKey => cachedServerData<ConnectionPageView>(scope, pageKey)?.data ?? null)
  return kept ? { ...base, items: kept.connections, nextCursor: kept.nextCursor, status: 'ready', pages: kept.pages } : base
}

/**
 * 54 끝난 연결 목록 for one scope (connection-list.ts; null: nothing to read). The first page is read when the scope is
 * set; `loadMore()` reads the next. Every page is kept for the page session like the other server views
 * (server-data-cache.ts, cleared on logout): coming back shows the pages already read at once, and the first one is read
 * again in the background when it is not fresh (new connections join at the top, the cursor of the pages read stays).
 * An answer for another scope (changed meanwhile) is dropped. `current`: the items are this scope's.
 */
export function useConnectionList(scopeValue: ConnectionListScope | null) {
  const { status: backendStatus, homeContentVersion } = useBackend()
  const { state: demo } = useDemo()
  const userId = demo.profile.loggedIn ? demo.profile.userId : undefined
  const scope = userId === undefined ? null : String(userId)
  const key = scopeValue && backendStatus === 'ready' && userId !== undefined ? connectionListKey(userId, homeContentVersion, scopeValue) : null
  // The scope as a value (callers pass a new object every render).
  const scopeSignature = scopeValue ? `${scopeValue.serverIds.join('+')}|${scopeValue.date ?? ''}` : ''
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableScope = useMemo(() => scopeValue, [scopeSignature])

  const [state, setState] = useState<ListState>(() => initialState(key, scope, stableScope))
  // A new scope starts from its kept pages (or loading): adjusted while rendering, not in an effect.
  if (state.key !== key) setState(initialState(key, scope, stableScope))

  const read = useCallback((listKey: string, query: ReturnType<typeof connectionListRequest>['query'], cursor: string | null, attempt: number) => {
    const pageKey = connectionPageKey(listKey, cursor)
    return sharedKeptRead(scope, pageKey, `${pageKey}#${attempt}`, async () => connectionPage(await getConnections(api, { ...query, cursor })))
  }, [scope])

  // The first page: when nothing is kept, or the kept one is not fresh (then merged into what shows).
  const attempt = state.key === key ? state.attempt : 0
  useEffect(() => {
    if (key === null || !stableScope) return
    const kept = attempt === 0 ? cachedServerData<ConnectionPageView>(scope, connectionPageKey(key, null)) : null
    if (kept && Date.now() - kept.at < SERVER_DATA_CACHE.freshMs) return
    const { query, keep } = connectionListRequest(stableScope)
    let current = true
    readConnectionPages(cursor => read(key, query, cursor, attempt), keep, null).then(
      page => {
        if (!current) return
        setState(previous => {
          if (previous.key !== key) return previous
          // Pages beyond the first already shown: the new first page joins them, their cursor stays.
          const keepMore = previous.status === 'ready' && previous.pages > 1
          return {
            ...previous,
            items: keepMore ? mergeConnections(previous.items, page.connections) : page.connections,
            nextCursor: keepMore ? previous.nextCursor : page.nextCursor,
            status: 'ready',
            pages: keepMore ? previous.pages : 1,
          }
        })
      },
      () => {
        if (!current) return
        // A failed refresh keeps the pages shown; only a list with nothing shows the error.
        setState(previous => previous.key !== key || previous.status === 'ready' ? previous : { ...previous, status: 'error' })
      },
    )
    return () => { current = false }
  }, [key, scope, stableScope, attempt, read])

  const latest = useRef(state)
  useEffect(() => { latest.current = state })

  const loadMore = useCallback(() => {
    const now = latest.current
    if (key === null || !stableScope || now.key !== key || now.status !== 'ready' || now.more === 'loading' || now.nextCursor === null) return
    const { query, keep } = connectionListRequest(stableScope)
    const cursor = now.nextCursor
    latest.current = { ...now, more: 'loading' }
    setState(previous => previous.key === key ? { ...previous, more: 'loading' } : previous)
    readConnectionPages(next => read(key, query, next, 0), keep, cursor).then(
      page => setState(previous => {
        if (previous.key !== key || previous.nextCursor !== cursor) return previous
        const items = mergeConnections(previous.items, page.connections)
        return { ...previous, items, nextCursor: page.nextCursor, more: 'idle', added: items.length - previous.items.length, pages: previous.pages + 1 }
      }),
      () => setState(previous => previous.key === key && previous.nextCursor === cursor ? { ...previous, more: 'error' } : previous),
    )
  }, [key, stableScope, read])

  const retry = useCallback(() => {
    setState(previous => previous.key === key ? { ...previous, status: 'loading', attempt: previous.attempt + 1 } : previous)
  }, [key])

  const current = key !== null && state.key === key
  return {
    /** The scope's connections so far, newest start first (empty while the first page loads). */
    items: current ? state.items : EMPTY,
    status: current ? state.status : ('loading' as const),
    current,
    /** Every page is read. */
    done: current && state.status === 'ready' && state.nextCursor === null,
    hasMore: current && state.status === 'ready' && state.nextCursor !== null,
    more: current ? state.more : ('idle' as const),
    added: current ? state.added : null,
    loadMore,
    retry,
  }
}
