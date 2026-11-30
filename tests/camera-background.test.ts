import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CAMERA_BACKGROUND_CHOICES, CAMERA_BACKGROUND_IDS, CAMERA_BACKGROUND_IMAGES, parseCameraBackground, virtualBackgroundSupported,
} from '../src/features/media/camera-backgrounds.ts'
import {
  FrameBudget, frameDue, frameSize, OVERLOAD_AVERAGE_MS, OVERLOAD_STREAK_FRAMES, OVERLOAD_WARMUP_FRAMES, VIRTUAL_BACKGROUND_FRAME_MS,
} from '../src/features/media/virtual-background-budget.ts'
import { SegmentationClient } from '../src/features/media/segmentation-client.ts'
import { sameOriginFetch } from '../src/features/media/same-origin-fetch.ts'
import { ConnectionSettingsStore, connectionSettingsKey, DEFAULT_CONNECTION_SETTINGS, parseConnectionSettings } from '../src/features/mates/connection-preferences.ts'
import { toServerSettings } from '../src/features/mates/connection-settings-sync.ts'

function memoryStorage() {
  const values = new Map<string, string>()
  return { values, getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
}

test('camera background choices: 없음 first, then 흐림 and three pictures, unique ids, every picture has a file', () => {
  assert.deepEqual(CAMERA_BACKGROUND_CHOICES.map((choice) => [choice.id, choice.kind]), [
    ['none', 'none'], ['blur', 'blur'], ['classroom-sunset', 'image'], ['library-rainy-night', 'image'], ['study-room-night-city', 'image'],
  ])
  assert.deepEqual(CAMERA_BACKGROUND_CHOICES.map((choice) => choice.id), [...CAMERA_BACKGROUND_IDS])
  for (const choice of CAMERA_BACKGROUND_CHOICES) {
    const image = CAMERA_BACKGROUND_IMAGES[choice.id]
    if (choice.kind === 'image') assert.match(image ?? '', /\/assets\/camera-backgrounds\/[\w-]+-v1\.webp$/)
    else assert.equal(image, null)
  }
})

test('the default is no background; saved values from other builds fall back to it, other fields kept', () => {
  assert.equal(DEFAULT_CONNECTION_SETTINGS.cameraBackground, 'none')
  for (const id of CAMERA_BACKGROUND_IDS) assert.equal(parseCameraBackground(id), id)
  for (const value of [undefined, null, '', 'removed-picture', 42, {}]) assert.equal(parseCameraBackground(value), 'none')
  const parsed = parseConnectionSettings({ talk: 'often', volume: 35, cameraBackground: 'removed-picture' })
  assert.equal(parsed.talk, 'often')
  assert.equal(parsed.volume, 35)
  assert.equal(parsed.cameraBackground, 'none')
})

test('the background is saved per account on this browser and never sent to the server', () => {
  const storage = memoryStorage()
  const store = new ConnectionSettingsStore(storage, 7)
  let notified = 0
  store.subscribe(() => { notified++ })
  store.update({ cameraBackground: 'study-room-night-city' })
  assert.equal(notified, 1)
  store.update({ cameraBackground: 'study-room-night-city' })
  assert.equal(notified, 1, 'the same choice does not notify again')
  assert.equal(new ConnectionSettingsStore(storage, 7).getSnapshot().cameraBackground, 'study-room-night-city')
  assert.equal(new ConnectionSettingsStore(storage, 8).getSnapshot().cameraBackground, 'none')
  assert.equal(JSON.parse(storage.values.get(connectionSettingsKey(7))!).cameraBackground, 'study-room-night-city')
  // The fallback after a failure: back to 「없음」, saved.
  store.update({ cameraBackground: 'none' })
  assert.equal(new ConnectionSettingsStore(storage, 7).getSnapshot().cameraBackground, 'none')
  assert.deepEqual(toServerSettings({ cameraBackground: 'blur' }), {})
})

test('virtual backgrounds need Worker, OffscreenCanvas and createImageBitmap', () => {
  const fn = function () {}
  assert.equal(virtualBackgroundSupported({ Worker: fn, OffscreenCanvas: fn, createImageBitmap: fn } as unknown as typeof globalThis), true)
  assert.equal(virtualBackgroundSupported({ Worker: fn, createImageBitmap: fn } as unknown as typeof globalThis), false)
  assert.equal(virtualBackgroundSupported({} as typeof globalThis), false)
})

test('the segmenter worker fetches only from the app origin (MediaPipe usage logs are refused)', async () => {
  const seen: string[] = []
  const fetcher = (async (input: string | URL | Request) => { seen.push(String(input)); return new Response('ok') }) as typeof fetch
  const guarded = sameOriginFetch(fetcher, 'http://app.test')
  assert.equal(await (await guarded('http://app.test/models/selfie_segmenter.tflite')).text(), 'ok')
  assert.equal(await (await guarded('/runtime/mediapipe/vision_wasm_internal.wasm')).text(), 'ok')
  await assert.rejects(guarded('https://odml.pa.googleapis.com/v1/log', { method: 'POST' }), /BLOCKED_OFF_ORIGIN/)
  await assert.rejects(guarded(new Request('https://example.com/x')), /BLOCKED_OFF_ORIGIN/)
  assert.deepEqual(seen, ['http://app.test/models/selfie_segmenter.tflite', '/runtime/mediapipe/vision_wasm_internal.wasm'])
})

test('frame pacing: at most 15 a second, one in flight, nothing while hidden', () => {
  assert.equal(Math.round(1000 / VIRTUAL_BACKGROUND_FRAME_MS), 15)
  assert.equal(frameDue({ now: 1000, lastAt: 1000 - VIRTUAL_BACKGROUND_FRAME_MS, busy: false, visible: true }), true)
  assert.equal(frameDue({ now: 1000, lastAt: 1000 - 30, busy: false, visible: true }), false)
  assert.equal(frameDue({ now: 1000, lastAt: 0, busy: true, visible: true }), false)
  assert.equal(frameDue({ now: 1000, lastAt: 0, busy: false, visible: false }), false)
})

test('frames are scaled down to the tile size, keeping the camera aspect, never up', () => {
  assert.deepEqual(frameSize(1280, 720), { width: 448, height: 252 })
  assert.deepEqual(frameSize(640, 480), { width: 448, height: 336 })
  assert.deepEqual(frameSize(320, 240), { width: 320, height: 240 })
  assert.equal(frameSize(0, 480), null)
})

test('overload: slow warm-up frames and short hitches are tolerated, a sustained slow average gives up', () => {
  const budget = new FrameBudget()
  for (let index = 0; index < OVERLOAD_WARMUP_FRAMES; index++) assert.equal(budget.record(2000), false, 'warm-up never counts')
  // Recovers: fast frames bring the average down before the streak runs out.
  let gaveUp = false
  for (let index = 0; index < 200; index++) gaveUp ||= budget.record(30)
  assert.equal(gaveUp, false)
  // One long hitch among fast frames.
  assert.equal(budget.record(1500), false)
  for (let index = 0; index < 60; index++) assert.equal(budget.record(30), false)

  const slow = new FrameBudget()
  let frames = 0
  while (!slow.record(OVERLOAD_AVERAGE_MS * 2) && frames < 500) frames++
  assert.equal(frames + 1, OVERLOAD_WARMUP_FRAMES + OVERLOAD_STREAK_FRAMES)
  assert.ok(slow.averageMs > OVERLOAD_AVERAGE_MS)
  slow.reset()
  assert.equal(slow.record(OVERLOAD_AVERAGE_MS * 2), false)
  assert.equal(new FrameBudget().record(Number.NaN), false)
})

type Posted = { type: string }
class FakeWorker {
  static last: FakeWorker | null = null
  posted: Posted[] = []
  terminated = false
  onmessage: ((event: { data: unknown }) => void) | null = null
  onerror: (() => void) | null = null
  onmessageerror: (() => void) | null = null
  constructor() { FakeWorker.last = this }
  postMessage(message: Posted) { this.posted.push(message) }
  terminate() { this.terminated = true }
  emit(data: unknown) { this.onmessage?.({ data }) }
}

function withBrowserStubs<T>(worker: unknown, run: () => Promise<T> | T) {
  const saved = { Worker: globalThis.Worker, window: (globalThis as { window?: unknown }).window }
  const timers: (() => void)[] = []
  Object.assign(globalThis, {
    Worker: worker,
    window: { setTimeout: (callback: () => void) => { timers.push(callback); return timers.length }, clearTimeout: () => {} },
  })
  return Promise.resolve().then(() => run()).finally(() => Object.assign(globalThis, saved))
}

test('segmentation client: a worker error or a failed model load turns the background off once', async () => {
  await withBrowserStubs(FakeWorker, async () => {
    let errors = 0
    const statuses: string[] = []
    const client = new SegmentationClient('http://app.test/', { onStatus: (status) => statuses.push(status), onError: () => { errors++ } })
    const worker = FakeWorker.last!
    assert.deepEqual(worker.posted, [{ type: 'init', baseUrl: 'http://app.test/' }])
    worker.emit({ type: 'status', value: 'error' })
    assert.equal(errors, 1)
    assert.equal(worker.terminated, true)
    assert.equal(client.getStatus(), 'closed')
    worker.onerror?.()
    client.fail()
    assert.equal(errors, 1, 'reported once')
    assert.deepEqual(statuses, ['closed'])
  })
})

test('segmentation client: frames before ready are dropped, results resolve, close never reports a failure', async () => {
  await withBrowserStubs(FakeWorker, async () => {
    let errors = 0
    const client = new SegmentationClient('http://app.test/', { onStatus: () => {}, onError: () => { errors++ } })
    const worker = FakeWorker.last!
    let closed = 0
    const bitmap = () => ({ close: () => { closed++ } }) as unknown as ImageBitmap
    assert.equal(await client.segment(bitmap()), null)
    assert.equal(closed, 1, 'a frame that cannot be segmented is closed')
    worker.emit({ type: 'status', value: 'ready' })
    assert.equal(client.getStatus(), 'ready')
    const pending = client.segment(bitmap())
    const sent = worker.posted.at(-1) as unknown as { type: string; id: number }
    assert.equal(sent.type, 'frame')
    const frame = bitmap(), mask = bitmap()
    worker.emit({ type: 'result', id: sent.id, frame, mask })
    assert.deepEqual(await pending, { frame, mask })
    const inFlight = client.segment(bitmap())
    client.close()
    assert.equal(await inFlight, null)
    assert.deepEqual(worker.posted.at(-1), { type: 'close' })
    // A late frame from the closed worker is released.
    const before = closed
    worker.emit({ type: 'result', id: 99, frame: bitmap(), mask: bitmap() })
    assert.equal(closed, before + 2)
    client.fail()
    assert.equal(errors, 0)
  })
})

test('segmentation client: without module workers the background turns off right away', async () => {
  class Unavailable { constructor() { throw new Error('no worker') } }
  await withBrowserStubs(Unavailable, async () => {
    let errors = 0
    const client = new SegmentationClient('http://app.test/', { onStatus: () => {}, onError: () => { errors++ } })
    await Promise.resolve()
    assert.equal(errors, 1)
    assert.equal(client.getStatus(), 'closed')
  })
})
