import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BLOCKED_TELEMETRY_HOSTS, blockTelemetryFetch, sameOriginFetch } from '../src/features/media/worker-fetch-guard.ts'
import { fetchVerifiedModel, REMOTE_VISION_MODELS } from '../src/features/media/vision-models.ts'

const ORIGIN = 'http://app.test'
const TELEMETRY = 'https://odml.pa.googleapis.com/v1/log'

function recorder() {
  const seen: string[] = []
  const fetcher = (async (input: RequestInfo | URL) => { seen.push(input instanceof Request ? input.url : String(input)); return new Response('ok') }) as typeof fetch
  return { seen, fetcher }
}

test('face detection worker: the usage statistics host fails like a network error', async () => {
  const { seen, fetcher } = recorder()
  const guarded = blockTelemetryFetch(fetcher, ORIGIN)
  await assert.rejects(guarded(TELEMETRY, { method: 'POST' }), (error: unknown) => error instanceof TypeError && /BLOCKED_TELEMETRY/.test(error.message))
  await assert.rejects(guarded(new Request(TELEMETRY, { method: 'POST' })), /BLOCKED_TELEMETRY/)
  await assert.rejects(guarded(new URL('https://ODML.pa.googleapis.com/other')), /BLOCKED_TELEMETRY/)
  assert.deepEqual(seen, [])
})

test('face detection worker: same-origin files and the remote behavior models on storage.googleapis.com still load', async () => {
  const { seen, fetcher } = recorder()
  const guarded = blockTelemetryFetch(fetcher, ORIGIN)
  const allowed = [
    '/models/face_landmarker.task',
    `${ORIGIN}/runtime/mediapipe/vision_wasm_module_internal.wasm`,
    REMOTE_VISION_MODELS.gesture.source,
    REMOTE_VISION_MODELS.phone.source,
  ]
  for (const url of allowed) assert.equal(await (await guarded(url)).text(), 'ok', url)
  assert.deepEqual(seen, allowed)
  assert.ok(REMOTE_VISION_MODELS.gesture.source.startsWith('https://storage.googleapis.com/'))
})

test('segmenter worker: only the app origin, and never the statistics host', async () => {
  const { seen, fetcher } = recorder()
  const guarded = sameOriginFetch(fetcher, ORIGIN)
  assert.equal(await (await guarded(`${ORIGIN}/models/selfie_segmenter.tflite`)).text(), 'ok')
  assert.equal(await (await guarded('/runtime/mediapipe/vision_wasm_module_internal.wasm')).text(), 'ok')
  await assert.rejects(guarded(TELEMETRY, { method: 'POST' }), /BLOCKED_OFF_ORIGIN/)
  await assert.rejects(guarded(REMOTE_VISION_MODELS.gesture.source), /BLOCKED_OFF_ORIGIN/)
  await assert.rejects(guarded(new Request('https://example.com/x')), /BLOCKED_OFF_ORIGIN/)
  assert.deepEqual(seen, [`${ORIGIN}/models/selfie_segmenter.tflite`, '/runtime/mediapipe/vision_wasm_module_internal.wasm'])
})

/** A fetcher whose responses ended up at `to` (as `fetch` reports after following redirects); records what it was asked. */
function redirecting(to: string) {
  const calls: { url: string; redirect?: RequestRedirect }[] = []
  let cancelled = 0
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: input instanceof Request ? input.url : String(input), redirect: init?.redirect })
    const response = new Response('moved')
    Object.defineProperty(response, 'url', { value: to })
    Object.defineProperty(response, 'redirected', { value: true })
    const cancel = response.body!.cancel.bind(response.body)
    response.body!.cancel = (reason?: unknown) => { cancelled++; return cancel(reason) }
    return response
  }) as typeof fetch
  return { calls, fetcher, cancelled: () => cancelled }
}

test('face detection worker: a request redirected to the statistics host fails like a network error', async () => {
  const { fetcher, cancelled } = redirecting(TELEMETRY)
  const guarded = blockTelemetryFetch(fetcher, ORIGIN)
  await assert.rejects(guarded('/models/face_landmarker.task'), (error: unknown) => error instanceof TypeError && /BLOCKED_TELEMETRY/.test(error.message))
  await assert.rejects(guarded(new Request(`${ORIGIN}/x`)), /BLOCKED_TELEMETRY/)
  assert.equal(cancelled(), 2, 'the refused body is closed')
})

test('face detection worker: other redirects and responses without an address still load (no redirect option forced)', async () => {
  const { calls, fetcher } = redirecting('https://storage.googleapis.com/mediapipe-models/other.task')
  const guarded = blockTelemetryFetch(fetcher, ORIGIN)
  assert.equal(await (await guarded(REMOTE_VISION_MODELS.gesture.source, { credentials: 'omit' })).text(), 'moved')
  assert.equal(calls[0]!.redirect, undefined, 'the model bucket may redirect: not pinned')
  const { fetcher: plain } = recorder()
  assert.equal(await (await blockTelemetryFetch(plain, ORIGIN)(`${ORIGIN}/a`)).text(), 'ok', 'a synthetic response has no url')
})

test('segmenter worker: every request is sent with redirect "error", init and request alike', async () => {
  const { calls, fetcher } = redirecting(`${ORIGIN}/models/selfie_segmenter.tflite`)
  const guarded = sameOriginFetch(fetcher, ORIGIN)
  await guarded('/models/selfie_segmenter.tflite')
  await guarded(`${ORIGIN}/runtime/mediapipe/vision_wasm_module_internal.wasm`, { redirect: 'follow', credentials: 'omit' })
  await guarded(new Request(`${ORIGIN}/models/selfie_segmenter.tflite`, { redirect: 'follow' }))
  assert.deepEqual(calls.map((call) => call.redirect), ['error', 'error', 'error'])
})

test('segmenter worker: a same-origin URL that redirects off the app origin is refused', async () => {
  // What the browser does with redirect "error": the 3xx itself is a network error, nothing is requested from its target.
  const erroring = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(init?.redirect, 'error')
    throw new TypeError('Failed to fetch')
  }) as typeof fetch
  await assert.rejects(sameOriginFetch(erroring, ORIGIN)('/models/selfie_segmenter.tflite'), /Failed to fetch/)
  // A fetcher that did follow (a response that ends elsewhere) is refused too, whichever host it ended at.
  for (const to of ['https://example.com/x', TELEMETRY, 'http://app.test.evil.com/x', 'http://app.test:8080/x']) {
    const { fetcher, cancelled } = redirecting(to)
    await assert.rejects(sameOriginFetch(fetcher, ORIGIN)('/models/selfie_segmenter.tflite'), /BLOCKED_(OFF_ORIGIN|TELEMETRY)/, to)
    assert.equal(cancelled(), 1, `the refused body is closed: ${to}`)
  }
  // A redirect that stays on the app origin and answers there still passes the response check.
  const { fetcher } = redirecting(`${ORIGIN}/models/selfie_segmenter.tflite`)
  assert.equal(await (await sameOriginFetch(fetcher, ORIGIN)('/models/selfie_segmenter.tflite')).text(), 'moved')
})

test('fetchVerifiedModel still downloads and verifies through the face guard (no redirect involved)', async () => {
  const model = REMOTE_VISION_MODELS.gesture
  const bytes = new Uint8Array([1, 2, 3])
  const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  const seen: string[] = []
  const fetcher = (async (input: RequestInfo | URL) => { seen.push(String(input)); return new Response(bytes) }) as typeof fetch
  const guarded = blockTelemetryFetch(fetcher, ORIGIN)
  assert.deepEqual([...await fetchVerifiedModel({ ...model, sha256: digest } as typeof model, guarded)], [1, 2, 3])
  assert.deepEqual(seen, [model.source])
})

test('both camera workers install their guard before MediaPipe runs', () => {
  const source = (name: string) => readFileSync(new URL(`../src/features/media/${name}`, import.meta.url), 'utf8')
  assert.match(source('vision.worker.ts'), /scope\.fetch = blockTelemetryFetch\(scope\.fetch\.bind\(scope\), scope\.location\.origin\)/)
  assert.match(source('segmenter.worker.ts'), /scope\.fetch = sameOriginFetch\(scope\.fetch\.bind\(scope\), scope\.location\.origin\)/)
})

test('the blocked host is the one the pinned MediaPipe runtime posts to', () => {
  const bundle = readFileSync(new URL('../node_modules/@mediapipe/tasks-vision/vision_bundle.mjs', import.meta.url), 'utf8')
  const hosts = [...bundle.matchAll(/url:"(https:\/\/[^"/]+)/g)].map((match) => new URL(match[1]!).hostname)
  assert.deepEqual([...new Set(hosts)], [...BLOCKED_TELEMETRY_HOSTS])
})
