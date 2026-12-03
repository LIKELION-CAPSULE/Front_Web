import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { LocalBetaStore, LOCAL_CHARACTER_ID } from '../src/features/local-demo/store.ts'

test('local mock: 51 picks an open scene only, and 16 sends a scene\'s intro on its first connection only', async () => {
  const server = await createServer({ configFile: false, envDir: false, logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, watch: null }, resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } } })
  try {
    const { createLocalTransport } = await server.ssrLoadModule('/src/features/local-demo/transport.ts') as typeof import('../src/features/local-demo/transport.ts')
    const store = new LocalBetaStore(null)
    const fetch = createLocalTransport(store, async () => new Response('asset'), 'http://local.test')
    const call = async (method: string, path: string, body?: object) => {
      const response = await fetch(`http://local.test/api/backend${path}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) })
      return { status: response.status, json: await response.json() }
    }
    const mate = `/mates/${LOCAL_CHARACTER_ID}`
    // The sample account is at stage 3: EP01–03 open.
    assert.equal((await call('GET', `${mate}/episodes`)).json.data.current, 'EP03')
    // A locked scene: 409 EPISODE_LOCKED, nothing changes. Unknown: 404. No code: 400.
    const locked = await call('PUT', `${mate}/episode`, { code: 'EP04' })
    assert.deepEqual([locked.status, locked.json.code], [409, 'EPISODE_LOCKED'])
    assert.equal((await call('PUT', `${mate}/episode`, { code: 'EP09' })).status, 404)
    assert.equal((await call('PUT', `${mate}/episode`, {})).status, 400)
    assert.equal((await call('GET', `${mate}/episodes`)).json.data.current, 'EP03')
    // The new contract: each open scene says it can be picked.
    const listed = (await call('GET', `${mate}/episodes`)).json.data
    assert.deepEqual(listed.episodes.map((item: { selectable?: boolean }) => item.selectable), [true, true, true, false, false])
    assert.equal(listed.selectable, true)
    // QA `capsule-local-episode-contract=old`: today's server — no per-scene value, `selectable` false until all five
    // are open, and 51 refuses an open scene.
    const storage = new Map<string, string>([['capsule-local-episode-contract', 'old']])
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
    Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: { getItem: (key: string) => storage.get(key) ?? null } })
    try {
      const old = (await call('GET', `${mate}/episodes`)).json.data
      assert.equal(old.selectable, false)
      assert.ok(old.episodes.every((item: object) => !('selectable' in item)))
      const refused = await call('PUT', `${mate}/episode`, { code: 'EP02' })
      assert.deepEqual([refused.status, refused.json.code], [409, 'EPISODE_LOCKED'])
    } finally {
      if (previous) Object.defineProperty(globalThis, 'sessionStorage', previous)
      else delete (globalThis as { sessionStorage?: unknown }).sessionStorage
    }
    // An open one: 200 in 50's shape, and the next connection is there.
    const picked = await call('PUT', `${mate}/episode`, { code: 'ep02' })
    assert.deepEqual([picked.status, picked.json.data.current, picked.json.data.selectable], [200, 'EP02', true])
    const first = await call('POST', '/connections', { mateId: LOCAL_CHARACTER_ID })
    assert.equal(first.json.data.episode, 'EP02')
    assert.equal(first.json.data.background, 'CHAERIN_EP02')
    assert.equal(first.json.data.outfit.code, 'CHAERIN_EP02_OUTFIT')
    // The first connection in EP02: its intro, paragraphs split by a blank line.
    const text: string = first.json.data.intro.text
    assert.match(text, /^밤 아홉 시\. /)
    assert.equal(text.split('\n\n').length, 7)
    const id = first.json.data.connectionId
    // 17 never sends it.
    const resumed = await call('POST', `/connections/${id}/resume`)
    assert.equal(resumed.json.data.intro, undefined)
    const totals = { connectedSeconds: 0, presentSeconds: 0, cameraOnSeconds: 0, pipSeconds: 0 }
    assert.equal((await call('POST', `/connections/${id}/end`, totals)).status, 200)
    // The second connection in EP02: none.
    const second = await call('POST', '/connections', { mateId: LOCAL_CHARACTER_ID })
    assert.deepEqual([second.json.data.episode, second.json.data.intro], ['EP02', null])
    await call('POST', `/connections/${second.json.data.connectionId}/end`, totals)
    // An earlier scene picked for the first time: its intro too (EP01, with the draft's struck paragraph left out).
    await call('PUT', `${mate}/episode`, { code: 'EP01' })
    const third = await call('POST', '/connections', { mateId: LOCAL_CHARACTER_ID })
    assert.equal(third.json.data.episode, 'EP01')
    assert.match(third.json.data.intro.text, /^종례가 끝난 지 한 시간째\./)
    assert.doesNotMatch(third.json.data.intro.text, /축구공|~~/)
  } finally {
    await server.close()
  }
})
