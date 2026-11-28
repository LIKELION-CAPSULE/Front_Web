/**
 * The last good answer of each server view, kept outside the screens (use-server-data.ts) for one page session, so
 * coming back to a tab (홈 → 내 메이트 → 내 기록 → 내 메이트) shows its data at once and reads it again quietly in the
 * background (stale-while-revalidate) instead of starting from the skeleton.
 *
 * - Entries are by `scope` (the account) and the read `key`, which already holds the user id and the home content
 *   version (a connection that ended bumps it): another key is never shown as this one's.
 * - Only good answers are kept (never errors), for at most `maxAgeMs`, at most `maxEntries` (oldest out first).
 * - `clearServerDataCache()` on logout / account change (DemoProvider `clear`).
 * - Reads of the same scope and token (`key#attempt`) in flight at once share one request.
 * Dependency-free so the tests import it directly.
 */
export const SERVER_DATA_CACHE = {
  /** Older than this, an entry is not shown (a fresh read starts from the skeleton as before). */
  maxAgeMs: 5 * 60_000,
  /** Newer than this, coming back shows it without reading again. */
  freshMs: 15_000,
  maxEntries: 40,
} as const

type Entry = { data: unknown; at: number }
const entries = new Map<string, Entry>()
const inflight = new Map<string, Promise<unknown>>()
const id = (scope: string | null, key: string) => `${scope ?? ''}\u0000${key}`

/** The kept answer for this scope and key, while it is not too old. */
export function cachedServerData<T>(scope: string | null, key: string | null, now = Date.now()): { data: T; at: number } | null {
  if (key === null) return null
  const entry = entries.get(id(scope, key))
  if (!entry) return null
  if (now - entry.at > SERVER_DATA_CACHE.maxAgeMs) {
    entries.delete(id(scope, key))
    return null
  }
  return entry as { data: T; at: number }
}

export function storeServerData(scope: string | null, key: string, data: unknown, now = Date.now()) {
  const entryId = id(scope, key)
  entries.delete(entryId)
  entries.set(entryId, { data, at: now })
  while (entries.size > SERVER_DATA_CACHE.maxEntries) entries.delete(entries.keys().next().value!)
}

/** One request for reads of the same scope and token running at once (two screens, StrictMode's second effect). */
export function sharedServerRead<T>(scope: string | null, token: string, load: () => Promise<T>): Promise<T> {
  const entryId = id(scope, token)
  const running = inflight.get(entryId)
  if (running) return running as Promise<T>
  const read = load().finally(() => { if (inflight.get(entryId) === read) inflight.delete(entryId) })
  inflight.set(entryId, read)
  return read
}

/** Logout, withdrawal, another account: nothing of the previous one may show. */
export function clearServerDataCache() {
  entries.clear()
  inflight.clear()
}
