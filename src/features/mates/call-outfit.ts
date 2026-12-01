/**
 * What the mate wore in a connection (16 · 17 `outfit.code`), kept per connection in this tab's session storage, so the
 * record page after the hang-up wears the same outfit (the live model's `setOutfit` and its loading still). Used only
 * while 22 · 23 do not send `outfit` themselves (backend request 2026-12-01). A record opened later in another tab, the
 * default outfit, or a storage failure keeps nothing: the record wears the model's default. Never throws.
 */
type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export const CALL_OUTFIT_PREFIX = 'capsule-call-outfit:'
const key = (connectionId: string) => `${CALL_OUTFIT_PREFIX}${connectionId}`
/** A server outfit code is a model label (e.g. `school_uniform`, `네이비 가디건`): short text, never markup. */
const MAX_CODE_LENGTH = 80

function cleanCode(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const code = value.trim()
  return code && code.length <= MAX_CODE_LENGTH ? code : undefined
}

/** `code` null/undefined (the default outfit, or none sent) forgets any earlier one for the connection. */
export function rememberCallOutfit(connectionId: string, code: string | null | undefined, storage: StorageLike | undefined = sessionStorageOrUndefined()) {
  if (!connectionId || !storage) return
  try {
    const clean = cleanCode(code)
    if (clean) storage.setItem(key(connectionId), clean)
    else storage.removeItem(key(connectionId))
  } catch { /* The record wears the default outfit. */ }
}

export function recallCallOutfit(connectionId: string, storage: StorageLike | undefined = sessionStorageOrUndefined()): string | undefined {
  if (!connectionId || !storage) return undefined
  try {
    return cleanCode(storage.getItem(key(connectionId)))
  } catch {
    return undefined
  }
}

/**
 * The record's outfit: 22 · 23 `outfit` when the server sends the field (a code, or null for the default), else what
 * this tab remembers from the call, else the default (null).
 */
export function recordOutfitCode(serverCode: string | null | undefined, connectionId: string, storage?: StorageLike): string | null {
  if (serverCode !== undefined) return serverCode
  return recallCallOutfit(connectionId, storage) ?? null
}

function sessionStorageOrUndefined(): StorageLike | undefined {
  try {
    return typeof sessionStorage === 'undefined' ? undefined : sessionStorage
  } catch {
    return undefined
  }
}
