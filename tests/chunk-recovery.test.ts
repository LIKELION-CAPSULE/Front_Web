import assert from 'node:assert/strict'
import test from 'node:test'
import { CHUNK_RELOAD_GUARD_MS, CHUNK_RELOAD_KEY, inCall, installChunkRecovery, mayReloadForChunk, reloadIfPending, resetChunkRecovery } from '../src/app/chunk-recovery.ts'

function memory() {
  const map = new Map<string, string>()
  return { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => { map.set(key, value) }, removeItem: (key: string) => { map.delete(key) } }
}

function fakeWindow(pathname: string) {
  const listeners: ((event: Event) => void)[] = []
  return {
    target: { addEventListener: (_type: string, listener: (event: Event) => void) => { listeners.push(listener) }, location: { pathname } },
    fire: () => { const event = new Event('vite:preloadError', { cancelable: true }); for (const listener of listeners) listener(event); return event },
  }
}

test('chunk recovery: one reload, then the guard holds (no reload loop) until it expires', () => {
  resetChunkRecovery()
  const storage = memory()
  let reloads = 0, now = 1_000_000
  const page = fakeWindow('/records')
  installChunkRecovery(page.target as never, { reload: () => { reloads++ }, now: () => now, storage: () => storage })
  const first = page.fire()
  assert.equal(reloads, 1)
  assert.equal(first.defaultPrevented, true)
  assert.equal(storage.getItem(CHUNK_RELOAD_KEY), String(now))
  // The reloaded page fails again right away: no second reload, the error goes on to the screen.
  now += 5_000
  const again = page.fire()
  assert.equal(reloads, 1)
  assert.equal(again.defaultPrevented, false)
  // Much later (another deploy): it may reload once more.
  now += CHUNK_RELOAD_GUARD_MS
  page.fire()
  assert.equal(reloads, 2)
})

test('chunk recovery: never during a call — put off to the next screen change', () => {
  resetChunkRecovery()
  const storage = memory()
  let reloads = 0
  const page = fakeWindow('/connect/chaerin')
  installChunkRecovery(page.target as never, { reload: () => { reloads++ }, now: () => 1_000, storage: () => storage })
  const event = page.fire()
  assert.equal(reloads, 0)
  assert.equal(event.defaultPrevented, false)
  reloadIfPending('/connect/chaerin', { reload: () => { reloads++ }, now: () => 2_000, storage: () => storage })
  assert.equal(reloads, 0, 'still on the call')
  reloadIfPending('/connections/9', { reload: () => { reloads++ }, now: () => 3_000, storage: () => storage })
  assert.equal(reloads, 1, 'reloads after the call')
  reloadIfPending('/', { reload: () => { reloads++ }, now: () => 4_000, storage: () => storage })
  assert.equal(reloads, 1, 'only once')
})

test('chunk recovery: no storage means no mark can hold, so it never reloads; call paths', () => {
  assert.equal(mayReloadForChunk(null, 1), false)
  assert.equal(mayReloadForChunk(memory(), 1), true)
  assert.ok(inCall('/connect/chaerin') && inCall('/tour/call/chaerin'))
  assert.ok(!inCall('/connections/9') && !inCall('/') && !inCall('/connect'))
})
