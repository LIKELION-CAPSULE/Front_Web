import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { LocalBetaStore, LOCAL_CHARACTER_ID } from '../src/features/local-demo/store.ts'
import { reportTapCount } from '../src/features/backend/adapters.ts'

test('22 · 23 응답 어댑터: tapCount는 0 이상 정수만, 아니면 undefined(옛 서버·깨진 값)', () => {
  assert.equal(reportTapCount({ tapCount: 12 }), 12)
  assert.equal(reportTapCount({ tapCount: 0 }), 0)
  for (const value of [undefined, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '3', null]) {
    assert.equal(reportTapCount({ tapCount: value as never }), undefined, String(value))
  }
  assert.equal(reportTapCount(undefined), undefined)
})

test('mock 서버: 21 · 22 tapCount는 큰 값만 남기고, 22 · 23 응답에 실린다', async () => {
  const server = await createServer({ configFile: false, envDir: false, logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, watch: null }, resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } } })
  try {
    const { createLocalTransport, validTapCount } = await server.ssrLoadModule('/src/features/local-demo/transport.ts') as typeof import('../src/features/local-demo/transport.ts')
    assert.equal(validTapCount({}), undefined)
    assert.equal(validTapCount({ tapCount: 0 }), 0)
    assert.equal(validTapCount({ tapCount: 100_000 }), 100_000)
    for (const bad of [-1, 100_001, 1.5, '3']) assert.equal(validTapCount({ tapCount: bad }), null)

    const store = new LocalBetaStore(null)
    const fetch = createLocalTransport(store, async () => new Response('asset'), 'http://local.test')
    const request = (path: string, body?: object) => fetch(`http://local.test/api/backend${path}`, { method: body ? 'POST' : 'GET', ...(body ? { body: JSON.stringify(body) } : {}) })
    const totals = { connectedSeconds: 0, presentSeconds: 0, cameraOnSeconds: 0, pipSeconds: 0 }
    const { data } = await (await request('/connections', { mateId: LOCAL_CHARACTER_ID })).json()
    const path = `/connections/${data.connectionId}`

    assert.equal((await request(`${path}/heartbeat`, { ...totals, tapCount: 2 })).status, 200)
    assert.equal((await request(`${path}/heartbeat`, { ...totals, tapCount: 1 })).status, 200, 'a smaller value is ignored, not refused')
    assert.equal(store.data.active?.tapCount, 2)
    for (const tapCount of [-1, 100_001, 1.5, '3']) {
      assert.equal((await (await request(`${path}/heartbeat`, { ...totals, tapCount })).json()).code, 'INVALID_CONNECTION_TIME')
    }
    assert.equal(store.data.active?.tapCount, 2)

    const report = await (await request(`${path}/end`, { ...totals, tapCount: 3, endType: 'NORMAL' })).json()
    assert.equal(report.data.tapCount, 3)
    assert.equal((await (await request(path)).json()).data.tapCount, 3, '23 says the same')
    assert.equal((await (await request(`${path}/end`, totals)).json()).data.tapCount, 3, '22 again returns the same record')

    // Without a tapCount in 21 or 22 the report says 0; a 22 without it keeps 21's last.
    const second = await (await request('/connections', { mateId: LOCAL_CHARACTER_ID })).json()
    const secondPath = `/connections/${second.data.connectionId}`
    assert.equal((await (await request(`${secondPath}/end`, totals)).json()).data.tapCount, 0)
    const third = await (await request('/connections', { mateId: LOCAL_CHARACTER_ID })).json()
    const thirdPath = `/connections/${third.data.connectionId}`
    await request(`${thirdPath}/heartbeat`, { ...totals, tapCount: 7 })
    assert.equal((await (await request(`${thirdPath}/end`, totals)).json()).data.tapCount, 7)
  } finally { await server.close() }
})
