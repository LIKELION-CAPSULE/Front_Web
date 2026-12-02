/**
 * Cross-tab authentication coordination (refresh lock + logout/token sync).
 * Uses Web Locks (`navigator.locks`) to prevent parallel refresh_token rotation races across tabs,
 * and `BroadcastChannel` (with `localStorage` storage-event fallback) to propagate refreshed tokens
 * and sign-out/withdrawal events to all open tabs immediately.
 */

const CHANNEL_NAME = 'capsule-auth-sync'
const LOCK_NAME = 'capsule-auth-refresh'
const STORAGE_KEY = 'capsule-auth-sync:v1'

export type AuthSyncMessage =
  | { type: 'token'; accessToken: string; at: number }
  | { type: 'logout'; at: number }

const tabId = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
  ? crypto.randomUUID()
  : String(Math.random())

type WireMessage = AuthSyncMessage & { sender: string }

function getChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null
  try { return new BroadcastChannel(CHANNEL_NAME) } catch { return null }
}

/** Serialize an async refresh operation across all tabs of this origin when Web Locks are available. */
export async function withCrossTabRefreshLock<T>(task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
  if (!locks || typeof locks.request !== 'function') return task()
  return locks.request(LOCK_NAME, task)
}

/** Broadcast an auth state change (fresh access token or logout) to sibling tabs. */
export function publishAuthSync(message: AuthSyncMessage): void {
  const wire: WireMessage = { ...message, sender: tabId }
  const channel = getChannel()
  if (channel) {
    try { channel.postMessage(wire) } catch { /* Channel closed. */ }
    channel.close()
    return
  }
  // Fallback when BroadcastChannel is unavailable: write-then-remove triggers `storage` in other tabs.
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(wire))
      window.localStorage.removeItem(STORAGE_KEY)
    } catch { /* Storage blocked. */ }
  }
}

/** Subscribe to auth state changes published by sibling tabs. */
export function subscribeAuthSync(listener: (message: AuthSyncMessage) => void): () => void {
  const handle = (raw: unknown) => {
    if (!raw || typeof raw !== 'object') return
    const wire = raw as Partial<WireMessage>
    if (wire.sender === tabId || typeof wire.at !== 'number') return
    if (wire.type === 'logout') listener({ type: 'logout', at: wire.at })
    else if (wire.type === 'token' && typeof wire.accessToken === 'string' && wire.accessToken) {
      listener({ type: 'token', accessToken: wire.accessToken, at: wire.at })
    }
  }
  const channel = getChannel()
  if (channel) {
    channel.onmessage = (event) => handle(event.data)
    return () => { channel.close() }
  }
  if (typeof window === 'undefined') return () => {}
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY || !event.newValue) return
    try { handle(JSON.parse(event.newValue)) } catch { /* Ignore malformed payloads. */ }
  }
  window.addEventListener('storage', onStorage)
  return () => { window.removeEventListener('storage', onStorage) }
}
