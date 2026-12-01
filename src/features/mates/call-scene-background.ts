/**
 * The scene background of a connection (16 · 17 `background` → `backgrounds[].imageUrl`, the room the call was in),
 * kept per connection in session storage, so the record page after the hang-up shows the place they just were. 22 · 23
 * (the record) carry no background, and /end clears the call's visuals. A record opened in another tab, an older
 * server or a storage failure has none: the record page keeps the usual room. Storage failures never throw.
 */
type StorageLike = Pick<Storage, 'getItem' | 'setItem'>
const key = (connectionId: string) => `capsule-call-background:${connectionId}`

/** Only http(s) image addresses (absolute or on this page's origin). */
export function sceneBackgroundUrl(value: unknown, base = pageOrigin()): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined
  try {
    const url = new URL(value.trim(), base)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined
  } catch {
    return undefined
  }
}

export function rememberCallBackground(connectionId: string, imageUrl: string | undefined, storage: StorageLike | undefined = sessionStorageOrUndefined()) {
  const url = sceneBackgroundUrl(imageUrl)
  if (!connectionId || !url || !storage) return
  try {
    storage.setItem(key(connectionId), url)
  } catch { /* The record page keeps the usual room. */ }
}

export function recallCallBackground(connectionId: string, storage: StorageLike | undefined = sessionStorageOrUndefined()): string | undefined {
  if (!connectionId || !storage) return undefined
  try {
    return sceneBackgroundUrl(storage.getItem(key(connectionId)))
  } catch {
    return undefined
  }
}

function pageOrigin(): string {
  return typeof location === 'undefined' ? 'https://capsule.invalid' : location.origin
}

function sessionStorageOrUndefined(): StorageLike | undefined {
  try {
    return typeof sessionStorage === 'undefined' ? undefined : sessionStorage
  } catch {
    return undefined
  }
}
