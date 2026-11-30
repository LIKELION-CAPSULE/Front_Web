import test from 'node:test'
import assert from 'node:assert/strict'
import { canPrefetchModels, cancelModelPrefetch, markModelFetched, modelFileUrls, pauseModelPrefetch, prefetchModels, prefetchTargets, PREFETCH_MAX_MODELS, resetModelPrefetch, resumeModelPrefetch } from '../src/features/live2d/model-prefetch.ts'

test('prefetch targets: the choices either side of the current one (wrapping), each once, never the current one', () => {
  const urls = ['/a.model3.json', '/b.model3.json', '/c.model3.json']
  assert.deepEqual(prefetchTargets(urls, 0), ['/b.model3.json', '/c.model3.json'])
  assert.deepEqual(prefetchTargets(urls, 1), ['/c.model3.json', '/a.model3.json'])
  assert.deepEqual(prefetchTargets(['/a', '/b'], 0), ['/b'], 'two choices: the other one once')
  assert.deepEqual(prefetchTargets(['/a'], 0), [])
  assert.deepEqual(prefetchTargets(['/a', null, '/c', '/a'], 0), [], 'a static neighbour and the same model again are skipped')
  assert.deepEqual(prefetchTargets(['/a', null, '/c', '/d'], 2), ['/d'])
})

test('prefetch is off when saving data, on 2g, or with little memory or few cores', () => {
  assert.equal(canPrefetchModels({ deviceMemory: 8, hardwareConcurrency: 8, connection: { effectiveType: '4g' } }), true)
  assert.equal(canPrefetchModels({}), true, 'unknown values do not block')
  assert.equal(canPrefetchModels({ connection: { saveData: true } }), false)
  assert.equal(canPrefetchModels({ connection: { effectiveType: '2g' } }), false)
  assert.equal(canPrefetchModels({ connection: { effectiveType: 'slow-2g' } }), false)
  assert.equal(canPrefetchModels({ deviceMemory: 2 }), false)
  assert.equal(canPrefetchModels({ hardwareConcurrency: 2 }), false)
  assert.equal(canPrefetchModels(null), false, 'no navigator')
})

test('the files of a model’s first draw, resolved against its model3.json', () => {
  const urls = modelFileUrls({ FileReferences: { Moc: 'm.moc3', Textures: ['t/0.png', 't/1.png', 't/0.png'], Physics: 'p.physics3.json', Pose: '', DisplayInfo: 'd.cdi3.json' } }, 'https://cdn.example/avatars/a/a.model3.json')
  assert.deepEqual(urls, ['https://cdn.example/avatars/a/m.moc3', 'https://cdn.example/avatars/a/t/0.png', 'https://cdn.example/avatars/a/t/1.png', 'https://cdn.example/avatars/a/p.physics3.json', 'https://cdn.example/avatars/a/d.cdi3.json'])
  assert.deepEqual(modelFileUrls({}, 'https://cdn.example/a.model3.json'), [])
  assert.deepEqual(modelFileUrls({ FileReferences: { Moc: 'm.moc3', Motions: { Idle: [{ File: 'motions/idle_0.motion3.json' }, { File: 'motions/idle_1.motion3.json' }], TapBody: [{ File: 't.motion3.json' }] } } }, 'https://cdn.example/a/a.model3.json'),
    ['https://cdn.example/a/m.moc3', 'https://cdn.example/a/motions/idle_0.motion3.json'], 'the first idle motion (the held start plays it), no other motion')
})

test('prefetch downloads into the cache only: each model once, one at a time, at most PREFETCH_MAX_MODELS per session', async () => {
  resetModelPrefetch()
  const requested: string[] = []
  const original = globalThis.fetch
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input)
    requested.push(url)
    if (url.endsWith('.model3.json')) return new Response(JSON.stringify({ FileReferences: { Moc: 'x.moc3', Textures: ['x.png'] } }))
    return new Response(new Uint8Array(4))
  }) as typeof fetch
  try {
    const models = Array.from({ length: PREFETCH_MAX_MODELS + 2 }, (_, index) => `https://cdn.example/m${index}/m.model3.json`)
    prefetchModels(models.slice(0, 2))
    prefetchModels(models.slice(0, 2)) // again: nothing new
    prefetchModels(models)
    await new Promise(resolve => setTimeout(resolve, 50))
    const modelFiles = requested.filter(url => url.endsWith('.model3.json'))
    assert.equal(modelFiles.length, PREFETCH_MAX_MODELS)
    assert.equal(new Set(modelFiles).size, modelFiles.length)
    assert.equal(requested.length, PREFETCH_MAX_MODELS * 3, 'model3.json, moc and texture per model')
  } finally {
    globalThis.fetch = original
    resetModelPrefetch()
  }
})

/** A fetch whose texture downloads wait until released (or aborted), recording every request. */
function slowFetch() {
  const requested: string[] = []
  const aborted: string[] = []
  const waiting: (() => void)[] = []
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requested.push(url)
    if (url.endsWith('.model3.json')) return new Response(JSON.stringify({ FileReferences: { Moc: 'x.moc3', Textures: ['x.png'] } }))
    if (url.endsWith('.png')) {
      await new Promise<void>((resolve, reject) => {
        waiting.push(resolve)
        init?.signal?.addEventListener('abort', () => { aborted.push(url); reject(new DOMException('aborted', 'AbortError')) })
      })
    }
    return new Response(new Uint8Array(4))
  }) as typeof fetch
  const tick = () => new Promise(resolve => setTimeout(resolve, 10))
  const release = async () => { while (waiting.length) waiting.shift()!(); await tick() }
  const models = () => requested.filter(url => url.endsWith('.model3.json')).map(url => url.split('/').at(-2))
  return { fetcher, requested, aborted, release, tick, models }
}

test('prefetch: the latest order goes first; a pause stops the queue and sends another model’s download back in line', async () => {
  resetModelPrefetch()
  const original = globalThis.fetch
  const slow = slowFetch()
  globalThis.fetch = slow.fetcher
  const url = (name: string) => `https://cdn.example/${name}/m.model3.json`
  try {
    prefetchModels([url('b'), url('c'), url('d')])
    await slow.tick()
    assert.deepEqual(slow.models(), ['b'], 'one model at a time')
    // The user picks d: b is aborted and goes back to the front; nothing starts while d loads for real.
    pauseModelPrefetch(url('d'))
    await slow.tick()
    assert.deepEqual(slow.aborted, ['https://cdn.example/b/x.png'])
    await slow.release()
    assert.deepEqual(slow.models(), ['b'], 'paused: nothing new')
    // d is on screen: it is never fetched again, and the order around d comes first (c, then b back in line).
    markModelFetched(url('d'))
    prefetchModels([url('c')])
    resumeModelPrefetch()
    await slow.tick()
    assert.deepEqual(slow.models(), ['b', 'c'])
    await slow.release()
    await slow.release()
    assert.deepEqual(slow.models(), ['b', 'c', 'b'], 'b again after c (its files were not all fetched)')
    await slow.release()
    assert.deepEqual(slow.models(), ['b', 'c', 'b'], 'd was loaded for real: never prefetched')
  } finally {
    globalThis.fetch = original
    resetModelPrefetch()
  }
})

test('prefetch: pausing for the model already downloading lets it finish (the real load shares it)', async () => {
  resetModelPrefetch()
  const original = globalThis.fetch
  const slow = slowFetch()
  globalThis.fetch = slow.fetcher
  const url = (name: string) => `https://cdn.example/${name}/m.model3.json`
  try {
    prefetchModels([url('b'), url('c')])
    await slow.tick()
    pauseModelPrefetch(url('b'))
    await slow.release()
    assert.deepEqual(slow.aborted, [])
    assert.deepEqual(slow.models(), ['b'], 'c waits for the pause to end')
    resumeModelPrefetch()
    await slow.tick()
    assert.deepEqual(slow.models(), ['b', 'c'])
    await slow.release()
    cancelModelPrefetch()
    prefetchModels([url('b'), url('c')])
    await slow.tick()
    assert.deepEqual(slow.models(), ['b', 'c'], 'both done: never again this session')
  } finally {
    globalThis.fetch = original
    resetModelPrefetch()
  }
})

test('prefetch targets for the whole list: nearest first, alternating after and before', () => {
  const urls = ['/0', '/1', '/2', '/3', '/4', '/5']
  assert.deepEqual(prefetchTargets(urls, 0, Math.ceil(urls.length / 2)), ['/1', '/5', '/2', '/4', '/3'])
  assert.deepEqual(prefetchTargets(urls, 5, 3), ['/0', '/4', '/1', '/3', '/2'])
})
