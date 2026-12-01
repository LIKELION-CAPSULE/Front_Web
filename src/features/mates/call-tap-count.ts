/**
 * How many times the user stroked the mate (「쓰다듬기」: a tap on her, or the button) in a connection. The running total is
 * kept per connection in session storage and sent with every heartbeat (21) and the end (22) as `tapCount`; the server keeps
 * the largest value it got and answers it in 22 · 23 (backend api.md 2026-12-01), so the record page after the hang-up can
 * say 「쓰다듬기 3번」 on any tab or device. Session storage keeps the count over a reload of this tab; a connection resumed
 * (17) in another tab counts from 0 there, which the server's «larger only» rule never lets lower the stored one.
 * `resolveCallTapCount` picks what the record shows: the server's total, else (an older server without the field, or 0)
 * this tab's own count; 0 shows no chip (never 「0번」, never a guess). Only a tap that made her react counts (a tap during
 * the cooldown or while a reply is on its way does nothing). A resumed connection continues from 17's `tapCount`
 * (`adoptServerCallTaps`). Storage failures never throw. Dependency-free
 * (tests/call-tap-count.test.ts).
 */
type StorageLike = Pick<Storage, 'getItem' | 'setItem'>
export const CALL_TAP_PREFIX = 'capsule-call-taps:'
/** 21 · 22 refuse a `tapCount` above this (400), so a count never goes past it. */
export const MAX_CALL_TAPS = 100_000
const key = (connectionId: string) => `${CALL_TAP_PREFIX}${connectionId}`

/** Adds one tap to the connection and returns the new count (0 when nothing could be kept). */
export function rememberCallTap(connectionId: string | undefined, storage: StorageLike | undefined = sessionStorageOrUndefined()): number {
  if (!connectionId || !storage) return 0
  const next = Math.min(recallCallTapCount(connectionId, storage) + 1, MAX_CALL_TAPS)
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
    return Number.isSafeInteger(value) && value > 0 ? Math.min(value, MAX_CALL_TAPS) : 0
  } catch {
    return 0
  }
}

/**
 * A connection resumed (17, a reload or another tab) continues from the server's total: 17 `tapCount` is the largest 21 · 22
 * value it got. Raises this tab's own count to it when it is the larger one (a lower or invalid value changes nothing: the
 * tab's count may be ahead of a heartbeat the server has not seen yet), and returns the count to continue from. Never throws.
 */
export function adoptServerCallTaps(connectionId: string | undefined, server: number | undefined, storage: StorageLike | undefined = sessionStorageOrUndefined()): number {
  const local = recallCallTapCount(connectionId, storage)
  if (!connectionId || !storage || server === undefined || !Number.isSafeInteger(server) || server <= local || server > MAX_CALL_TAPS) return local
  try {
    storage.setItem(key(connectionId), String(server))
    return server
  } catch {
    return local
  }
}

/**
 * The count the record shows: 22 · 23's `tapCount` when the server sent a positive one (the same on every tab and device),
 * else this tab's own count (a server without the field answers none; it answers 0 for none). 0 → no chip.
 */
export function resolveCallTapCount(connectionId: string | undefined, server: number | undefined, storage?: StorageLike): number {
  if (server !== undefined && server > 0) return server
  return recallCallTapCount(connectionId, storage ?? sessionStorageOrUndefined())
}

function sessionStorageOrUndefined(): StorageLike | undefined {
  try {
    return typeof sessionStorage === 'undefined' ? undefined : sessionStorage
  } catch {
    return undefined
  }
}
