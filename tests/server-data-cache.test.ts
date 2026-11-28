import assert from 'node:assert/strict'
import test from 'node:test'
import { cachedServerData, clearServerDataCache, SERVER_DATA_CACHE, serverDataWriter, sharedKeptRead, sharedServerRead, storeServerData } from '../src/features/backend/server-data-cache.ts'
import { isCurrentServerData, resolveServerData } from '../src/features/backend/server-data.ts'

test('server data cache: by account and key, only while fresh enough, never another account or key', () => {
  clearServerDataCache()
  storeServerData('7', '7:3', { capsules: 4 }, 1000)
  assert.deepEqual(cachedServerData('7', '7:3', 2000)?.data, { capsules: 4 })
  assert.equal(cachedServerData('8', '7:3', 2000), null, 'another account')
  assert.equal(cachedServerData('7', '7:4', 2000), null, 'a newer home content version (a connection ended)')
  assert.equal(cachedServerData('7', '7:3', 1000 + SERVER_DATA_CACHE.maxAgeMs + 1), null, 'too old')
  assert.equal(cachedServerData('7', null), null)
})

test('server data cache: at most maxEntries (oldest out), cleared on logout', () => {
  clearServerDataCache()
  for (let index = 0; index <= SERVER_DATA_CACHE.maxEntries; index++) storeServerData('7', `k${index}`, index, 1000)
  assert.equal(cachedServerData('7', 'k0', 1000), null)
  assert.equal(cachedServerData('7', `k${SERVER_DATA_CACHE.maxEntries}`, 1000)?.data, SERVER_DATA_CACHE.maxEntries)
  clearServerDataCache()
  assert.equal(cachedServerData('7', 'k1', 1000), null)
})

test('server data cache: reads of the same account and token at once share one request', async () => {
  clearServerDataCache()
  let calls = 0
  const load = () => { calls++; return new Promise<number>(resolve => setTimeout(() => resolve(5), 5)) }
  const [a, b] = await Promise.all([sharedServerRead('7', 'k#0', load), sharedServerRead('7', 'k#0', load)])
  assert.deepEqual([a, b, calls], [5, 5, 1])
  await sharedServerRead('7', 'k#0', load)
  assert.equal(calls, 2, 'a later read asks again')
})

test('coming back to a key: its kept answer is current at once (no skeleton, not dimmed) while it is read again', () => {
  const pending = { token: null, value: { status: 'loading' as const, data: null, error: null } }
  const back = resolveServerData({ key: 'k', token: 'k#0', state: pending, last: null, scope: '7', cached: { key: 'k', data: 3 } })
  assert.deepEqual([back.status, back.data, isCurrentServerData(back, 'k')], ['ready', 3, true])
  // A kept answer of another key is never this key's.
  const other = resolveServerData({ key: 'k2', token: 'k2#0', state: pending, last: { scope: '7', key: 'k', data: 3 }, scope: '7', cached: { key: 'k', data: 3 } })
  assert.deepEqual([other.status, isCurrentServerData(other, 'k2')], ['loading', false])
  // The background read failed: the kept answer stays as this key's.
  const failed = resolveServerData({ key: 'k', token: 'k#0', state: { token: 'k#0', value: { status: 'error', data: null, error: 'x' } }, last: null, scope: '7', cached: { key: 'k', data: 3 } })
  assert.deepEqual([failed.status, failed.data, isCurrentServerData(failed, 'k')], ['error', 3, true])
})

test('server data cache: a read still running at logout never fills the cache again when it lands', async () => {
  clearServerDataCache()
  let finish!: (value: { capsules: number }) => void
  const store = serverDataWriter('7', '7:0:mates')
  const read = sharedServerRead('7', '7:0:mates#0', () => new Promise<{ capsules: number }>(resolve => { finish = resolve }))
    .then(data => store(data, 1000))
  // Logout (DemoProvider clear) while the request is on its way; the same account signs in again (home version 0 again).
  clearServerDataCache()
  finish({ capsules: 4 })
  assert.equal(await read, false)
  // Before the fix the old answer was back as fresh data, and within 15 s the new visit would not even read again.
  assert.equal(cachedServerData('7', '7:0:mates', 1000), null)
})

test('server data cache: an older read of a key finishing after a newer one does not overwrite it', () => {
  clearServerDataCache()
  const older = serverDataWriter('7', '7:0:records')
  const newer = serverDataWriter('7', '7:0:records')
  assert.equal(newer({ rows: 'new' }, 1000), true)
  assert.equal(older({ rows: 'old' }, 1001), false)
  assert.deepEqual(cachedServerData('7', '7:0:records', 1002)?.data, { rows: 'new' })
  // Another key (or account) is not held back by it.
  assert.equal(serverDataWriter('8', '8:0:records')({ rows: 'b' }, 1000), true)
  clearServerDataCache()
})

test('server data cache: the older read still fills it when the newer one has not answered (or failed), and leaving the screen keeps it', () => {
  clearServerDataCache()
  const older = serverDataWriter('7', '7:0:capsules')
  serverDataWriter('7', '7:0:capsules') // started, never answers
  assert.equal(older({ capsules: 2 }, 1000), true)
  assert.deepEqual(cachedServerData('7', '7:0:capsules', 1000)?.data, { capsules: 2 })
  // A later direct write wins over a read started before it.
  const before = serverDataWriter('7', '7:0:capsules')
  storeServerData('7', '7:0:capsules', { capsules: 3 }, 1001)
  assert.equal(before({ capsules: 1 }, 1002), false)
  assert.deepEqual(cachedServerData('7', '7:0:capsules', 1002)?.data, { capsules: 3 })
  clearServerDataCache()
})

/** A request the test finishes by hand, counting how often it was actually sent. */
function pending<T>() {
  let resolve!: (value: T) => void
  let sent = 0
  const promise = new Promise<T>(done => { resolve = done })
  return { load: () => { sent++; return promise }, resolve: (value: T) => resolve(value), sent: () => sent }
}

test('server data cache: a screen joining the old read R0 after the retry R1 started does not make R0 newer than R1', async () => {
  clearServerDataCache()
  const r0 = pending<{ rows: string }>()
  const r1 = pending<{ rows: string }>()
  // R0 (key#0) is sent, then 「다시 시도」 sends R1 (key#1).
  const first = sharedKeptRead('7', '7:0:records', '7:0:records#0', r0.load)
  const retried = sharedKeptRead('7', '7:0:records', '7:0:records#1', r1.load)
  // Before R1 answers (no fresh answer yet), another screen mounts on key#0 and joins R0 (no new request).
  const joined = sharedKeptRead('7', '7:0:records', '7:0:records#0', pending<{ rows: string }>().load)
  assert.equal(r0.sent(), 1)
  // R1 answers first, then R0 late: before the fix R0 was kept as the newest (the joining screen's writer was newer).
  r1.resolve({ rows: 'new' })
  assert.deepEqual(await retried, { rows: 'new' })
  r0.resolve({ rows: 'old' })
  assert.deepEqual(cachedServerData('7', '7:0:records')?.data, { rows: 'new' })
  // Both screens on R0 get the newer kept answer, not R0's.
  assert.deepEqual(await first, { rows: 'new' })
  assert.deepEqual(await joined, { rows: 'new' })
  clearServerDataCache()
})

test('server data cache: R0 alone still fills it and is shown as read', async () => {
  clearServerDataCache()
  const r0 = pending<number>()
  const read = sharedKeptRead('7', 'k', 'k#0', r0.load)
  const joined = sharedKeptRead('7', 'k', 'k#0', r0.load)
  r0.resolve(5)
  assert.deepEqual([await read, await joined, r0.sent()], [5, 5, 1])
  assert.equal(cachedServerData('7', 'k')?.data, 5)
  clearServerDataCache()
})

test('server data cache: after a clear, the new read of the same key keeps its request and answer whatever the old one does', async () => {
  // Old first: the old answer lands while the new request is still on its way.
  clearServerDataCache()
  const old = pending<string>()
  const oldRead = sharedKeptRead('7', '7:0:mates', '7:0:mates#0', old.load)
  clearServerDataCache() // logout; the same account signs in again (same scope, key and token)
  const fresh = pending<string>()
  const freshRead = sharedKeptRead('7', '7:0:mates', '7:0:mates#0', fresh.load)
  old.resolve('A-old')
  await oldRead
  assert.equal(cachedServerData('7', '7:0:mates'), null)
  // The new request is still the one in flight (the old one's finally did not drop it): joining it sends nothing.
  const third = pending<string>()
  const joined = sharedKeptRead('7', '7:0:mates', '7:0:mates#0', third.load)
  assert.equal(third.sent(), 0)
  fresh.resolve('A-new')
  assert.deepEqual([await freshRead, await joined], ['A-new', 'A-new'])
  assert.equal(cachedServerData('7', '7:0:mates')?.data, 'A-new')

  // New first: the old answer arriving afterwards changes nothing.
  clearServerDataCache()
  const old2 = pending<string>()
  const oldRead2 = sharedKeptRead('7', '7:0:mates', '7:0:mates#0', old2.load)
  clearServerDataCache()
  const fresh2 = pending<string>()
  const freshRead2 = sharedKeptRead('7', '7:0:mates', '7:0:mates#0', fresh2.load)
  fresh2.resolve('B-new')
  await freshRead2
  old2.resolve('B-old')
  assert.equal(await oldRead2, 'B-new', 'the old screen gets the newer kept answer')
  assert.equal(cachedServerData('7', '7:0:mates')?.data, 'B-new')
  clearServerDataCache()
})
