/**
 * How many times the user stroked the mate (「쓰다듬기」: a tap on her, or the button) in a connection, kept per connection in
 * session storage so the record page after the hang-up can say 「쓰다듬기 3번」. The server's record (22 · 23) has no such
 * field (docs/BACKEND_API.md ReportResponse: `messageCount` · `returnCount` only), so this is this tab's own count: a record
 * opened in another tab or on another device, a reload with the storage gone or a storage failure has none, and the record
 * shows no chip (never 「0번」, never a guess). Only a tap that made her react counts (a tap during the cooldown or while a
 * reply is on its way does nothing). Storage failures never throw. Dependency-free (tests/call-tap-count.test.ts).
 */
type StorageLike = Pick<Storage, 'getItem' | 'setItem'>
export const CALL_TAP_PREFIX = 'capsule-call-taps:'
const key = (connectionId: string) => `${CALL_TAP_PREFIX}${connectionId}`

/** Adds one tap to the connection and returns the new count (0 when nothing could be kept). */
export function rememberCallTap(connectionId: string | undefined, storage: StorageLike | undefined = sessionStorageOrUndefined()): number {
  if (!connectionId || !storage) return 0
  const next = recallCallTapCount(connectionId, storage) + 1
  try {
    storage.setItem(key(connectionId), String(next))
    return next
  } catch {
    return 0
  }
}

/** The taps this tab counted for the connection; 0 when none were (or none can be known). */
export function recallCallTapCount(connectionId: string | undefined, storage: StorageLike | undefined = sessionStorageOrUndefined()): number {
  if (!connectionId || !storage) return 0
  try {
    const value = Number(storage.getItem(key(connectionId)))
    return Number.isSafeInteger(value) && value > 0 ? value : 0
  } catch {
    return 0
  }
}

function sessionStorageOrUndefined(): StorageLike | undefined {
  try {
    return typeof sessionStorage === 'undefined' ? undefined : sessionStorage
  } catch {
    return undefined
  }
}
