/**
 * Runs `fn` with the global `sessionStorage` hidden. Node 25+ exposes a global `sessionStorage` (24 does not), and the
 * default-storage helpers (`sessionStorageOrUndefined()`) pick it up whenever a test passes `undefined` to mean
 * «no storage». Wrap those cases so they mean the same on every Node version. Synchronous only.
 */
export function withoutGlobalSessionStorage<T>(fn: () => T): T {
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  Object.defineProperty(globalThis, 'sessionStorage', { value: undefined, configurable: true, writable: true })
  try {
    return fn()
  } finally {
    if (saved) Object.defineProperty(globalThis, 'sessionStorage', saved)
    else delete (globalThis as { sessionStorage?: unknown }).sessionStorage
  }
}
