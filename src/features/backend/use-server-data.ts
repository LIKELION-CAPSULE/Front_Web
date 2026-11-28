import { useCallback, useEffect, useRef, useState } from 'react'
import { resolveServerData, type ServerData, type ServerDataInput } from './server-data'
import { cachedServerData, SERVER_DATA_CACHE, serverDataWriter, sharedServerRead } from './server-data-cache'

export type { ServerData } from './server-data'

/**
 * Reads one server view for `key` (null: nothing to read yet). A new key starts a new read and the previous answer is
 * ignored when it arrives late (filters changed meanwhile); the last good data stays shown while the next loads, with
 * the key it came from (`dataKey`, server-data.ts): a screen shows its sums only for the key it asked for.
 * `retry()` reads the same key again. `scope` (default: the key) limits what is kept: pass the account so a filter change
 * keeps the last answer on screen while another account starts empty.
 *
 * Coming back to a key read in this page session (server-data-cache.ts): its last answer shows at once as this key's
 * data, and it is read again in the background (not when it is only seconds old). Reads of one key share a request.
 */
export function useServerData<T>(key: string | null, load: () => Promise<T>, scope: string | null = key): ServerData<T> & { retry: () => void } {
  const [attempt, setAttempt] = useState(0)
  /** The answer and the read it belongs to (`key#attempt`); a newer read shows as loading with the last data. */
  const [state, setState] = useState<ServerDataInput<T>['state']>({ token: null, value: { status: 'loading', data: null, error: null } })
  /** Kept only within one `scope` (an account): another account never sees the previous one's data. */
  const [last, setLast] = useState<ServerDataInput<T>['last']>(null)
  const loadRef = useRef(load)
  useEffect(() => { loadRef.current = load })
  const token = key === null ? null : `${key}#${attempt}`

  const cached = attempt === 0 ? cachedServerData<T>(scope, key) : null

  useEffect(() => {
    if (token === null || key === null) return
    let current = true
    // Just read (another screen, a quick tab switch): that answer is this read's, no request.
    const kept = attempt === 0 ? cachedServerData<T>(scope, key) : null
    if (kept && Date.now() - kept.at < SERVER_DATA_CACHE.freshMs) {
      queueMicrotask(() => {
        if (!current) return
        setState({ token, value: { status: 'ready', data: kept.data, error: null } })
        setLast({ scope, key, data: kept.data })
      })
      return () => { current = false }
    }
    // Taken now: a logout meanwhile, or a newer read of this key finishing first, keeps this answer out of the cache.
    const store = serverDataWriter(scope, key)
    sharedServerRead(scope, token, () => loadRef.current()).then(
      data => {
        // Kept even when this screen has gone (the next visit shows it); errors never are.
        store(data)
        if (!current) return
        setState({ token, value: { status: 'ready', data, error: null } })
        setLast({ scope, key, data })
      },
      reason => {
        if (!current) return
        setState({ token, value: { status: 'error', data: null, error: reason instanceof Error ? reason.message : '요청을 처리하지 못했어요.' } })
      },
    )
    // A newer read (or leaving) drops this one's answer.
    return () => { current = false }
  }, [token, key, scope, attempt])

  const retry = useCallback(() => setAttempt(value => value + 1), [])
  return { ...resolveServerData({ key, token, state, last, scope, cached: cached && key !== null ? { key, data: cached.data } : null }), retry }
}
