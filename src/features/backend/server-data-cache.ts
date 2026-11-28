/**
 * The last good answer of each server view, kept outside the screens (use-server-data.ts) for one page session, so
 * coming back to a tab (홈 → 내 메이트 → 내 기록 → 내 메이트) shows its data at once and reads it again quietly in the
 * background (stale-while-revalidate) instead of starting from the skeleton.
 *
 * - Entries are by `scope` (the account) and the read `key`, which already holds the user id and the home content
 *   version (a connection that ended bumps it): another key is never shown as this one's.
 * - Only good answers are kept (never errors), for at most `maxAgeMs`, at most `maxEntries` (oldest out first).
 * - `clearServerDataCache()` on logout / account change (DemoProvider `clear`).
 * - A read keeps its answer through `serverDataWriter()`, taken when it starts: nothing once the cache was cleared
 *   since (a late answer of the account that left), nor over the answer of a read of the same key started after it.
 *   Leaving the screen does not cancel it (the next visit shows it).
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
/** Bumped by every clear: writers taken before it are stale. */
let generation = 0
/** Start order of reads (`serverDataWriter`), and per entry the start number of the read whose answer it holds. */
let started = 0
const written = new Map<string, number>()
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

function keep(entryId: string, data: unknown, now: number) {
  entries.delete(entryId)
  entries.set(entryId, { data, at: now })
  while (entries.size > SERVER_DATA_CACHE.maxEntries) entries.delete(entries.keys().next().value!)
}

export function storeServerData(scope: string | null, key: string, data: unknown, now = Date.now()) {
  const entryId = id(scope, key)
  written.set(entryId, ++started)
  keep(entryId, data, now)
}

/**
 * For a read about to start: keeps its answer for `scope` and `key` unless the cache was cleared since (logout, another
 * account) or a read of the same key started later has already kept its own. Returns whether it was kept.
 */
export function serverDataWriter(scope: string | null, key: string): (data: unknown, now?: number) => boolean {
  const since = generation
  const order = ++started
  const entryId = id(scope, key)
  return (data, now = Date.now()) => {
    if (since !== generation || (written.get(entryId) ?? 0) > order) return false
    written.set(entryId, order)
    keep(entryId, data, now)
    return true
  }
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
  generation++
  entries.clear()
  inflight.clear()
  written.clear()
}
