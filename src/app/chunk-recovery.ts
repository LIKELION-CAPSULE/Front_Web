/**
 * After a deploy, a tab opened before it still asks for the old build's chunks (`/assets/LoginPage-old.js`), which are
 * gone (404): a lazy screen cannot load. Vite reports that as `vite:preloadError` (production builds). This reloads the
 * page once so the new index.html and its chunks are used:
 * - once: `sessionStorage[CHUNK_RELOAD_KEY]` holds when it last reloaded; within `CHUNK_RELOAD_GUARD_MS` another failure is
 *   left as it is (the screen's own error), so a chunk that is really broken never reloads in a loop. Older marks expire.
 * - never mid-call: on the call screens a reload would end the connection, so the reload waits for the next screen
 *   change (`reloadIfPending`, called on navigation).
 * Kept dependency-free so the tests import it directly.
 */
export const CHUNK_RELOAD_KEY = 'capsule-chunk-reload'
export const CHUNK_RELOAD_GUARD_MS = 60_000

type SessionLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** The page may reload now for a failed chunk: not within the guard of the last such reload. */
export function mayReloadForChunk(storage: SessionLike | null, now: number): boolean {
  let last: number
  try { last = Number(storage?.getItem(CHUNK_RELOAD_KEY) ?? NaN) } catch { /* Storage blocked: no mark could hold, so never reload (no loop). */ return false }
  if (!storage) return false
  return !(Number.isFinite(last) && now - last >= 0 && now - last < CHUNK_RELOAD_GUARD_MS)
}

export function markChunkReload(storage: SessionLike | null, now: number) {
  try { storage?.setItem(CHUNK_RELOAD_KEY, String(now)) } catch { /* Without storage the guard cannot hold: mayReloadForChunk says no. */ }
}

/** A connection is running on this screen (the call, the practice call): a reload would end it. */
export function inCall(pathname: string): boolean {
  return /^\/(connect|tour\/call)\//.test(pathname)
}

let pending = false

/** Installs the handler once (production entry). `reload` / `now` / `storage` are injectable for tests. */
export function installChunkRecovery(target: Pick<Window, 'addEventListener'> & { location: Pick<Location, 'pathname'> } = window, options: {
  reload?: () => void
  now?: () => number
  storage?: () => SessionLike | null
} = {}) {
  const reload = options.reload ?? (() => window.location.reload())
  const now = options.now ?? Date.now
  const storage = options.storage ?? (() => { try { return window.sessionStorage } catch { return null } })
  target.addEventListener('vite:preloadError', (event: Event) => {
    const session = storage()
    if (!mayReloadForChunk(session, now())) return // Reloaded a moment ago and still failing: the screen's own error.
    if (inCall(target.location.pathname)) {
      // Keep the call: reload on the next screen change instead (the failed part stays as the screen handles it).
      pending = true
      return
    }
    event.preventDefault()
    markChunkReload(session, now())
    reload()
  })
}

/** On a screen change: a reload put off during a call happens now (if the guard allows). */
export function reloadIfPending(pathname: string, options: { reload?: () => void; now?: () => number; storage?: () => SessionLike | null } = {}) {
  if (!pending || inCall(pathname)) return
  pending = false
  const now = (options.now ?? Date.now)()
  const session = (options.storage ?? (() => { try { return window.sessionStorage } catch { return null } }))()
  if (!mayReloadForChunk(session, now)) return
  markChunkReload(session, now)
  ;(options.reload ?? (() => window.location.reload()))()
}

/** Tests: forget a put-off reload. */
export function resetChunkRecovery() { pending = false }
