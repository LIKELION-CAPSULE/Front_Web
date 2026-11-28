import assert from 'node:assert/strict'
import test from 'node:test'
import { cachedServerData, clearServerDataCache, SERVER_DATA_CACHE, sharedServerRead, storeServerData } from '../src/features/backend/server-data-cache.ts'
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
