import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BLOCKED_TELEMETRY_HOSTS, blockTelemetryFetch, sameOriginFetch } from '../src/features/media/worker-fetch-guard.ts'
import { REMOTE_VISION_MODELS } from '../src/features/media/vision-models.ts'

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
