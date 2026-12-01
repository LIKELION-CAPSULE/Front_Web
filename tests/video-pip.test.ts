import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createVideoPipController, readVideoPipDevFlags, readVideoPipTune, seekButton, VIDEO_PIP_FPS, videoPipActions, videoPipChosen, type VideoPipEnvironment,
} from '../src/features/mates/video-pip.ts'
import { liveRate, MSE_DEFAULTS, MSE_DURATION } from '../src/features/mates/video-pip-mse.ts'
import { coverCrop, wrapLines } from '../src/features/mates/video-pip-scene.ts'

const SAFARI: VideoPipEnvironment = { documentPip: false, captureStream: true, videoPip: true, webkit: true, finePointer: true }

test('미니 모드(보기 전용): desktop Safari only — Document PiP browsers keep theirs, phones and Android Chrome are left out', () => {
  assert.equal(videoPipChosen(SAFARI), true)
  // Chrome · Edge · Firefox 151+: Document PiP, untouched.
  assert.equal(videoPipChosen({ ...SAFARI, documentPip: true, webkit: false }), false)
  assert.equal(videoPipChosen({ ...SAFARI, documentPip: true }), false)
  // Android Chrome: video PiP but not WebKit. Safari on a phone: no fine pointer.
  assert.equal(videoPipChosen({ ...SAFARI, webkit: false }), false)
  assert.equal(videoPipChosen({ ...SAFARI, finePointer: false }), false)
  // No canvas stream or no video PiP (older Firefox): none.
  assert.equal(videoPipChosen({ ...SAFARI, captureStream: false }), false)
  assert.equal(videoPipChosen({ ...SAFARI, videoPip: false }), false)
  // Development `?safariPip=force`: any browser with video PiP.
  assert.equal(videoPipChosen({ ...SAFARI, documentPip: true, webkit: false }, true), true)
  assert.equal(videoPipChosen({ ...SAFARI, videoPip: false }, true), false)
})

function memoryStore() {
  const map = new Map<string, string>()
  return { map, getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => { map.set(key, value) }, removeItem: (key: string) => { map.delete(key) } }
}

test('미니 모드(보기 전용): ?safariPip=debug|force only in development, kept for the tab, ?safariPip=0 forgets', () => {
  const store = memoryStore()
  assert.deepEqual(readVideoPipDevFlags('?safariPip=force,debug', store, false), { debug: false, force: false, tune: {} })
  assert.equal(store.map.size, 0)
  assert.deepEqual(readVideoPipDevFlags('?safariPip=debug', store, true), { debug: true, force: false, tune: {} })
  assert.deepEqual(readVideoPipDevFlags('', store, true), { debug: true, force: false, tune: {} })
  assert.deepEqual(readVideoPipDevFlags('?safariPip=force,debug', store, true), { debug: true, force: true, tune: {} })
  assert.deepEqual(readVideoPipDevFlags('?safariPip=0', store, true), { debug: false, force: false, tune: {} })
  assert.deepEqual(readVideoPipDevFlags('', store, true), { debug: false, force: false, tune: {} })
})

test('미니 모드(보기 전용) dev tuning: fps, piece, bitrate, type, latency, the live stream to compare (kept with the flags)', () => {
  assert.deepEqual(readVideoPipTune(new URLSearchParams('pipFps=24&pipSlice=250&pipBitrate=3000000&pipType=main&pipLatency=0.8')), {
    fps: 24, mse: { sliceMs: 250, bitrate: 3_000_000, type: 'video/mp4;codecs=avc1.4D401F', latency: 0.8 },
  })
  assert.deepEqual(readVideoPipTune(new URLSearchParams('pipSource=stream&pipFps=99')), { fps: 30, source: 'stream' })
  assert.deepEqual(readVideoPipTune(new URLSearchParams('')), {})
  const store = memoryStore()
  readVideoPipDevFlags('?safariPip=debug&pipFps=30', store, true)
  assert.deepEqual(readVideoPipDevFlags('', store, true), { debug: true, force: false, tune: { fps: 30 } })
  assert.deepEqual(readVideoPipDevFlags('?safariPip=debug&pipFps=30', store, false), { debug: false, force: false, tune: {} })
})

test('미니 모드(보기 전용) MSE: the playhead is held behind the newest frame by the rate, a jump only when far behind', () => {
  assert.deepEqual(liveRate(0.5, 0.5), { rate: 1, jump: false })
  assert.deepEqual(liveRate(0.1, 0.5), { rate: 0.94, jump: false })
  assert.deepEqual(liveRate(0.7, 0.5), { rate: 1.04, jump: false })
  assert.deepEqual(liveRate(1.0, 0.5), { rate: 1.08, jump: false })
  assert.deepEqual(liveRate(2.5, 0.5), { rate: 1, jump: true })
})

test('미니 모드(보기 전용): ⏯ her voice always; ⟲10 말하기 and ⟳10 쓰다듬기 only for the finite video', () => {
  const calls: string[] = []
  const handlers = { setVoice: (on: boolean) => calls.push(`voice:${on}`), toggleTalk: () => calls.push('talk'), tap: () => calls.push('tap') }
  const actions = videoPipActions(handlers, true)
  actions.play?.(); actions.pause?.(); actions.seekbackward?.(); actions.seekforward?.()
  assert.deepEqual(calls, ['voice:true', 'voice:false', 'talk', 'tap'])
  // The live stream (fallback): Safari's ±10 do nothing there, so only ⏯.
  assert.deepEqual(Object.keys(videoPipActions(handlers, false)).sort(), ['pause', 'play'])
  // No speech recognition: no 말하기.
  assert.deepEqual(Object.keys(videoPipActions({ setVoice: () => {}, tap: () => {} }, true)).sort(), ['pause', 'play', 'seekforward'])
})

test('미니 모드(보기 전용): a seek of about ten seconds is a ±10 button; a dragged timeline is not', () => {
  assert.equal(seekButton(30, 20), 'seekbackward')
  assert.equal(seekButton(30, 40), 'seekforward')
  assert.equal(seekButton(30, 21.5), 'seekbackward')
  assert.equal(seekButton(30, 29), null)
  assert.equal(seekButton(30, 300), null)
  assert.equal(seekButton(300, 30), null)
})

/** Just enough of a page for the controller: canvas, a video that can go into PiP, timers, Media Session, and MSE. */
function fakePage({ mse = false } = {}) {
  const intervals = new Map<number, { fn: () => void; every: number }>()
  const timeouts = new Map<number, () => void>()
  let next = 0
  const recorders: FakeRecorder[] = []
  const sources: FakeSource[] = []
  class FakeBuffer extends EventTarget {
    updating = false
    mode = 'segments'
    appended = 0
    removed: [number, number][] = []
    appendBuffer() { this.appended++; this.updating = true; setImmediate(() => { this.updating = false; this.dispatchEvent(new Event('updateend')) }) }
    remove(start: number, end: number) { this.removed.push([start, end]) }
  }
  class FakeSource extends EventTarget {
    static isTypeSupported = (type: string) => type.startsWith('video/mp4')
    readyState = 'open'
    duration = NaN
    buffer: FakeBuffer | null = null
    ended = false
    constructor() { super(); sources.push(this) }
    addSourceBuffer() { this.buffer = new FakeBuffer(); return this.buffer }
    endOfStream() { this.ended = true }
  }
  class FakeRecorder {
    static isTypeSupported = (type: string) => type.startsWith('video/mp4')
    state = 'inactive'
    slice = 0
    ondataavailable: ((event: { data: Blob }) => void) | null = null
    onerror: ((event: Event) => void) | null = null
    constructor() { recorders.push(this) }
    start(slice: number) { this.state = 'recording'; this.slice = slice }
    stop() { this.state = 'inactive' }
  }
  const view = {
    setInterval: (fn: () => void, every: number) => { intervals.set(++next, { fn, every }); return next },
    clearInterval: (id: number) => { intervals.delete(id) },
    setTimeout: (fn: () => void) => { timeouts.set(++next, fn); return next },
    clearTimeout: (id: number) => { timeouts.delete(id) },
    ...(mse ? { MediaSource: FakeSource, MediaRecorder: FakeRecorder } : {}),
  }
  const tracks: { stopped: boolean; stop(): void }[] = []
  let bufferedEnd = 0
  const doc = Object.assign(new EventTarget(), {
    hidden: false, pictureInPictureEnabled: true, pictureInPictureElement: null as unknown, defaultView: view,
    exitPictureInPicture: async () => { const video = doc.pictureInPictureElement as EventTarget | null; doc.pictureInPictureElement = null; video?.dispatchEvent(new Event('leavepictureinpicture')) },
    createElement(tag: string) {
      if (tag === 'canvas') {
        return {
          width: 0, height: 0,
          getContext: () => ({}),
          captureStream: () => {
            const track = { stopped: false, stop() { this.stopped = true } }
            tracks.push(track)
            return { getVideoTracks: () => [track], getTracks: () => [track] }
          },
        }
      }
      const video = Object.assign(new EventTarget(), {
        muted: false, playsInline: false, tabIndex: 0, className: '', srcObject: null as unknown, src: '', readyState: 2, paused: false, removed: false,
        currentTime: 0, ownerDocument: doc, loaded: 0,
        buffered: { get length() { return bufferedEnd > 0 ? 1 : 0 }, start: () => Math.max(0, bufferedEnd - 20), end: () => bufferedEnd },
        setAttribute() {}, removeAttribute(name: string) { if (name === 'src') video.src = '' }, load() { video.loaded++ },
        play: async () => { video.paused = false }, pause() { video.paused = true }, remove() { video.removed = true },
        requestPictureInPicture: async () => { doc.pictureInPictureElement = video; video.dispatchEvent(new Event('enterpictureinpicture')) },
      })
      return video
    },
  })
  const host = { ownerDocument: doc, appended: [] as unknown[], append(node: unknown) { host.appended.push(node) } }
  const handlers = new Map<string, (() => void) | null>()
  const session = { metadata: null as unknown, playbackState: 'none', setActionHandler: (action: string, handler: (() => void) | null) => { handlers.set(action, handler) } }
  return { view, intervals, timeouts, tracks, doc, host, handlers, session, recorders, sources, setBufferedEnd: (value: number) => { bufferedEnd = value } }
}

async function withSession<T>(page: ReturnType<typeof fakePage>, run: () => Promise<T>) {
  const navigatorBefore = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const urlCreate = URL.createObjectURL
  const urlRevoke = URL.revokeObjectURL
  const revoked: string[] = []
  Object.defineProperty(globalThis, 'navigator', { value: { mediaSession: page.session }, configurable: true })
  ;(globalThis as { MediaMetadata?: unknown }).MediaMetadata = class { init: unknown; constructor(init: unknown) { this.init = init } }
  URL.createObjectURL = () => 'blob:fake'
  URL.revokeObjectURL = (url: string) => { revoked.push(url) }
  try { return await run().then(value => ({ value, revoked })) } finally {
    if (navigatorBefore) Object.defineProperty(globalThis, 'navigator', navigatorBefore)
    delete (globalThis as { MediaMetadata?: unknown }).MediaMetadata
    URL.createObjectURL = urlCreate
    URL.revokeObjectURL = urlRevoke
  }
}
const tick = () => new Promise(resolve => setImmediate(resolve))
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

test('미니 모드(보기 전용), no MSE here: the live stream, ⏯ only; opening claims it, closing gives it back, destroy releases all', async () => {
  const page = fakePage()
  await withSession(page, async () => {
    const calls: string[] = []
    let painted = 0
    const statuses: string[] = []
    const controller = createVideoPipController({
      host: page.host as unknown as HTMLElement,
      paint: () => { painted++ },
      onStatus: status => statuses.push(status),
      actions: seekButtons => videoPipActions({ setVoice: on => calls.push(`voice:${on}`), toggleTalk: () => calls.push('talk'), tap: () => calls.push('tap') }, seekButtons),
      metadata: () => ({ title: '채린' }),
    })
    const video = controller.video as unknown as { removed: boolean; srcObject: unknown; src: string }
    assert.equal(page.host.appended.length, 1, 'the video is in the page')
    assert.equal(controller.getStats().source, 'stream')
    assert.equal(video.srcObject, controller.stream)
    assert.ok(painted >= 1, 'a first frame at once (a video needs one before PiP)')
    assert.equal(controller.open(), true)
    await tick()
    assert.equal(controller.getStats().status, 'open')
    assert.deepEqual(statuses, ['open'])
    const [clock] = [...page.intervals.values()]
    assert.equal(clock?.every, Math.round(1000 / VIDEO_PIP_FPS))
    assert.deepEqual([...page.handlers.keys()].sort(), ['pause', 'play'])
    page.handlers.get('pause')!()
    assert.deepEqual(calls, ['voice:false'])
    controller.close()
    await tick()
    assert.equal(controller.getStats().status, 'idle')
    assert.equal(page.handlers.get('pause'), null)
    const before = painted
    controller.destroy()
    assert.equal(page.intervals.size, 0)
    assert.ok(page.tracks.every(track => track.stopped))
    assert.equal(video.removed, true)
    assert.equal(video.srcObject, null)
    assert.equal(controller.open(), false)
    assert.equal(painted, before)
  })
})

test('미니 모드(보기 전용), MSE: short pieces, a long finite video, ±10 read as the buttons and straight back to the live edge', async () => {
  const page = fakePage({ mse: true })
  const { revoked } = await withSession(page, async () => {
    const calls: string[] = []
    const controller = createVideoPipController({
      host: page.host as unknown as HTMLElement,
      paint: () => {},
      actions: seekButtons => videoPipActions({ setVoice: on => calls.push(`voice:${on}`), toggleTalk: () => calls.push('talk'), tap: () => calls.push('tap') }, seekButtons),
    })
    const video = controller.video as unknown as EventTarget & { currentTime: number; src: string; srcObject: unknown; loaded: number; removed: boolean }
    assert.equal(video.src, 'blob:fake')
    assert.equal(controller.getStats().source, 'starting')
    const source = page.sources[0]!
    source.dispatchEvent(new Event('sourceopen'))
    const recorder = page.recorders[0]!
    assert.equal(recorder.state, 'recording')
    assert.equal(recorder.slice, MSE_DEFAULTS.sliceMs)
    recorder.ondataavailable!({ data: new Blob([new Uint8Array(8)]) })
    for (let i = 0; i < 6; i++) await tick()
    assert.equal(source.duration, MSE_DURATION, 'finite, long')
    assert.equal(source.buffer?.mode, 'sequence')
    assert.equal(controller.getStats().source, 'mse')
    controller.open()
    await tick()
    assert.deepEqual([...page.handlers.keys()].sort(), ['pause', 'play', 'seekbackward', 'seekforward'])
    // Safari's ⟲10 moves the video ten seconds back: 말하기, and the picture is back at the live edge at once.
    page.setBufferedEnd(30)
    video.currentTime = 29.8
    video.dispatchEvent(new Event('timeupdate'))
    video.currentTime = 19.8
    video.dispatchEvent(new Event('seeking'))
    assert.deepEqual(calls, ['talk'])
    assert.equal(video.currentTime, 30 - MSE_DEFAULTS.latency)
    // Its own move back is not read as another press.
    video.dispatchEvent(new Event('seeking'))
    assert.deepEqual(calls, ['talk'])
    // ⟳10 (a moment later): 쓰다듬기, back to the edge.
    await sleep(450)
    video.currentTime = 39.88
    video.dispatchEvent(new Event('seeking'))
    assert.deepEqual(calls, ['talk', 'tap'])
    assert.equal(video.currentTime, 30 - MSE_DEFAULTS.latency)
    // A timeline dragged far away: no button, only back to the edge.
    await sleep(450)
    video.currentTime = 2
    video.dispatchEvent(new Event('seeking'))
    assert.deepEqual(calls, ['talk', 'tap'])
    assert.equal(video.currentTime, 30 - MSE_DEFAULTS.latency)
    // Destroy: recorder stopped, media source ended, object URL revoked, the video's source gone.
    controller.destroy()
    assert.equal(recorder.state, 'inactive')
    assert.equal(recorder.ondataavailable, null)
    assert.equal(source.ended, true)
    assert.equal(video.src, '')
    assert.ok(video.loaded >= 1)
    assert.equal(video.removed, true)
    assert.equal(page.intervals.size, 0, 'no keep-live timer left')
  })
  assert.ok(revoked.includes('blob:fake'))
})

test('미니 모드(보기 전용), MSE fails (encoder error): the live stream instead, and the ±10 buttons go', async () => {
  const page = fakePage({ mse: true })
  const { revoked } = await withSession(page, async () => {
    const controller = createVideoPipController({
      host: page.host as unknown as HTMLElement,
      paint: () => {},
      actions: seekButtons => videoPipActions({ setVoice: () => {}, toggleTalk: () => {}, tap: () => {} }, seekButtons),
    })
    page.sources[0]!.dispatchEvent(new Event('sourceopen'))
    controller.open()
    await tick()
    page.recorders[0]!.onerror!(new Event('error'))
    const video = controller.video as unknown as { srcObject: unknown; src: string }
    assert.equal(controller.getStats().source, 'stream')
    assert.equal(video.srcObject, controller.stream)
    assert.equal(video.src, '')
    assert.equal(page.recorders[0]!.state, 'inactive')
    assert.deepEqual([...page.handlers.entries()].filter(([, handler]) => handler).map(([action]) => action).sort(), ['pause', 'play'])
    controller.destroy()
  })
  assert.ok(revoked.includes('blob:fake'))
})

test('미니 모드(보기 전용) scene: lines wrap at spaces, long words by character, overflow ends with …', () => {
  const measure = (value: string) => [...value].length * 10
  assert.deepEqual(wrapLines('가나다 라마바 사아', 70, measure, 3), ['가나다 라마바', '사아'])
  assert.deepEqual(wrapLines('가나다라마바사아자차', 40, measure, 3), ['가나다라', '마바사아', '자차'])
  const cut = wrapLines('하나 둘 셋 넷 다섯 여섯 일곱 여덟', 50, measure, 2)
  assert.equal(cut.length, 2)
  assert.ok(cut[1]!.endsWith('…'))
  assert.ok(measure(cut[1]!) <= 50)
  assert.deepEqual(wrapLines('   ', 50, measure, 2), [])
})

test('미니 모드(보기 전용) scene: a landscape stage crops to the portrait frame across its middle, top kept', () => {
  const crop = coverCrop(1000, 800, 320, 400, 0)
  assert.equal(crop.sh, 800)
  assert.equal(crop.sw, 640)
  assert.equal(crop.sx, 180)
  assert.equal(crop.sy, 0)
})
