import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createVideoPipController, readVideoPipDevFlags, VIDEO_PIP_FPS, videoPipActions, videoPipChosen, videoPipPlayLabel, type VideoPipEnvironment,
} from '../src/features/mates/video-pip.ts'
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
  assert.deepEqual(readVideoPipDevFlags('?safariPip=force,debug', store, false), { debug: false, force: false, buttons: null })
  assert.equal(store.map.size, 0)
  assert.deepEqual(readVideoPipDevFlags('?safariPip=debug', store, true), { debug: true, force: false, buttons: null })
  assert.deepEqual(readVideoPipDevFlags('', store, true), { debug: true, force: false, buttons: null })
  assert.deepEqual(readVideoPipDevFlags('?safariPip=force,debug', store, true), { debug: true, force: true, buttons: null })
  assert.deepEqual(readVideoPipDevFlags('?safariPip=0', store, true), { debug: false, force: false, buttons: null })
  assert.deepEqual(readVideoPipDevFlags('', store, true), { debug: false, force: false, buttons: null })
})

test('미니 모드(보기 전용): ⏯ is 말하기 (press to listen, press again to send); 음성 only without speech recognition', () => {
  const calls: string[] = []
  const talk = videoPipActions({ setVoice: on => calls.push(`voice:${on}`), toggleTalk: () => calls.push('talk') })
  talk.play(); talk.pause()
  assert.deepEqual(calls, ['talk', 'talk'], 'play and pause are the same press')
  const voice = videoPipActions({ setVoice: on => calls.push(`voice:${on}`) })
  voice.play(); voice.pause()
  assert.deepEqual(calls.slice(2), ['voice:true', 'voice:false'])
  // ⟳10 / ⏭ = 쓰다듬기; ⟲10 / ⏮ = nothing.
  const all = videoPipActions({ setVoice: () => {}, toggleTalk: () => {}, tap: () => calls.push('tap') })
  all.seekforward(); all.nexttrack(); all.seekbackward(); all.previoustrack()
  assert.deepEqual(calls.slice(4), ['tap', 'tap'])
  assert.equal(videoPipPlayLabel(true), '말하기')
  assert.equal(videoPipPlayLabel(false), '음성')
})

/** Just enough of a page for the controller: canvas, a video that can go into PiP, timers, Media Session. */
function fakePage() {
  const intervals = new Map<number, { fn: () => void; every: number }>()
  const timeouts = new Map<number, () => void>()
  let next = 0
  const view = {
    setInterval: (fn: () => void, every: number) => { intervals.set(++next, { fn, every }); return next },
    clearInterval: (id: number) => { intervals.delete(id) },
    setTimeout: (fn: () => void) => { timeouts.set(++next, fn); return next },
    clearTimeout: (id: number) => { timeouts.delete(id) },
  }
  const tracks: { stopped: boolean; stop(): void }[] = []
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
        muted: false, playsInline: false, tabIndex: 0, className: '', srcObject: null as unknown, readyState: 2, paused: false, removed: false,
        currentTime: 0, ownerDocument: doc,
        setAttribute() {}, play: async () => { video.paused = false }, pause() { video.paused = true }, remove() { video.removed = true },
        requestPictureInPicture: async () => { doc.pictureInPictureElement = video; video.dispatchEvent(new Event('enterpictureinpicture')) },
      })
      return video
    },
  })
  const host = { ownerDocument: doc, appended: [] as unknown[], append(node: unknown) { host.appended.push(node) } }
  const handlers = new Map<string, (() => void) | null>()
  const session = { metadata: null as unknown, playbackState: 'none', setActionHandler: (action: string, handler: (() => void) | null) => { handlers.set(action, handler) } }
  return { view, intervals, timeouts, tracks, doc, host, handlers, session }
}

async function withSession(page: ReturnType<typeof fakePage>, run: () => Promise<void>) {
  const navigatorBefore = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { value: { mediaSession: page.session }, configurable: true })
  ;(globalThis as { MediaMetadata?: unknown }).MediaMetadata = class { init: unknown; constructor(init: unknown) { this.init = init } }
  try { await run() } finally {
    if (navigatorBefore) Object.defineProperty(globalThis, 'navigator', navigatorBefore)
    delete (globalThis as { MediaMetadata?: unknown }).MediaMetadata
  }
}
const tick = () => new Promise(resolve => setImmediate(resolve))

test('미니 모드(보기 전용): the live stream; opening claims ⏯ (말하기), one press at a time, closing gives it back, destroy releases all', async () => {
  const page = fakePage()
  await withSession(page, async () => {
    const calls: string[] = []
    let painted = 0
    const statuses: string[] = []
    const controller = createVideoPipController({
      host: page.host as unknown as HTMLElement,
      paint: () => { painted++ },
      onStatus: status => statuses.push(status),
      actions: () => videoPipActions({ setVoice: on => calls.push(`voice:${on}`), toggleTalk: () => calls.push('talk') }),
      metadata: () => ({ title: '채린' }),
    })
    const video = controller.video as unknown as { removed: boolean; srcObject: unknown }
    assert.equal(page.host.appended.length, 1, 'the video is in the page')
    assert.equal(video.srcObject, controller.stream, 'the live stream')
    assert.ok(painted >= 1, 'a first frame at once (a video needs one before PiP)')
    assert.equal(controller.open(), true)
    await tick()
    assert.equal(controller.getStats().status, 'open')
    assert.deepEqual(statuses, ['open'])
    const [clock] = [...page.intervals.values()]
    assert.equal(clock?.every, Math.round(1000 / VIDEO_PIP_FPS))
    assert.deepEqual([...page.handlers.keys()].sort(), ['nexttrack', 'pause', 'play', 'previoustrack', 'seekbackward', 'seekforward'])
    page.handlers.get('pause')!()
    page.handlers.get('play')!()
    assert.deepEqual(calls, ['talk'], 'two calls at once are one press')
    await new Promise(resolve => setTimeout(resolve, 450))
    page.handlers.get('play')!()
    assert.deepEqual(calls, ['talk', 'talk'])
    controller.close()
    await tick()
    assert.equal(controller.getStats().status, 'idle')
    assert.equal(page.handlers.get('pause'), null)
    assert.equal(page.handlers.get('play'), null)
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

test('미니 모드(보기 전용): ⟳10 reaches 쓰다듬기 by any path (Media Session, the video seeking or jumping), once per press, logged with its path', async () => {
  const page = fakePage()
  await withSession(page, async () => {
    const calls: string[] = []
    const controller = createVideoPipController({
      host: page.host as unknown as HTMLElement,
      paint: () => {},
      actions: () => videoPipActions({ setVoice: () => calls.push('voice'), toggleTalk: () => calls.push('talk'), tap: () => calls.push('tap') }),
    })
    const video = controller.video as unknown as EventTarget & { currentTime: number }
    controller.open()
    await tick()
    const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
    page.handlers.get('seekforward')!()
    // The same press arriving a second way at once (the video moved too): counted once.
    video.currentTime = 10
    video.dispatchEvent(new Event('seeking'))
    assert.deepEqual(calls, ['tap'])
    await sleep(450)
    video.currentTime = 20
    video.dispatchEvent(new Event('seeking'))
    assert.deepEqual(calls, ['tap', 'tap'])
    await sleep(450)
    // A jump forward that playback does not explain.
    video.currentTime = 40
    video.dispatchEvent(new Event('timeupdate'))
    assert.deepEqual(calls, ['tap', 'tap', 'tap'])
    await sleep(450)
    // ⟲10 / ⏮: nothing.
    page.handlers.get('seekbackward')!()
    await sleep(450)
    page.handlers.get('previoustrack')!()
    assert.deepEqual(calls, ['tap', 'tap', 'tap'])
    const log = controller.getStats().log.join('\n')
    assert.match(log, /쓰다듬기 ← mediaSession seekforward/)
    assert.match(log, /쓰다듬기 ← video seeking seekforward/)
    assert.match(log, /쓰다듬기 ← currentTime 점프 seekforward/)
    assert.match(log, /무동작 ← mediaSession seekbackward/)
    controller.destroy()
    assert.equal(page.handlers.get('seekforward'), null)
  })
})

test('미니 모드(보기 전용) diagnostics: button variants v1–v4 (?safariPip=debug,v2 …)', async () => {
  const store = memoryStore()
  assert.deepEqual(readVideoPipDevFlags('?safariPip=debug,v2', store, true), { debug: true, force: false, buttons: 'v2' })
  assert.deepEqual(readVideoPipDevFlags('', store, true), { debug: true, force: false, buttons: 'v2' })
  assert.equal(readVideoPipDevFlags('?safariPip=debug,v3', store, false).buttons, null)
  const run = async (buttons: 'v1' | 'v2' | 'v3' | 'v4') => {
    const page = fakePage()
    let result = { handlers: [] as string[], cleared: [] as string[], metadata: false, remote: false, tapped: 0 }
    await withSession(page, async () => {
      let tapped = 0
      const info = console.info
      console.info = () => {}
      try {
        const controller = createVideoPipController({
          host: page.host as unknown as HTMLElement,
          paint: () => {},
          debug: true,
          buttons,
          actions: () => videoPipActions({ setVoice: () => {}, toggleTalk: () => {}, tap: () => { tapped++ } }),
          metadata: () => ({ title: '채린' }),
        })
        controller.open()
        await tick()
        page.handlers.get('nexttrack')?.()
        result = {
          handlers: [...page.handlers.entries()].filter(([, handler]) => handler).map(([action]) => action).sort(),
          cleared: [...page.handlers.entries()].filter(([, handler]) => !handler).map(([action]) => action).sort(),
          metadata: page.session.metadata !== null,
          remote: Boolean((controller.video as unknown as { disableRemotePlayback?: boolean }).disableRemotePlayback),
          tapped,
        }
        assert.ok(controller.getStats().log.some(line => line.includes(`버튼 변형 ${buttons}`)))
        controller.destroy()
      } finally { console.info = info }
    })
    return result
  }
  const v1 = await run('v1')
  assert.deepEqual(v1.handlers, ['pause', 'play'])
  assert.deepEqual(v1.cleared, ['seekbackward', 'seekforward', 'seekto'])
  assert.equal(v1.metadata, false)
  const v2 = await run('v2')
  assert.deepEqual(v2.handlers, ['nexttrack', 'pause', 'play', 'previoustrack'])
  assert.equal(v2.tapped, 1, '⏭ = 쓰다듬기')
  assert.equal(v2.metadata, false)
  const v3 = await run('v3')
  assert.deepEqual(v3.handlers, ['nexttrack', 'pause', 'play', 'previoustrack'])
  assert.equal(v3.metadata, true)
  assert.equal(v3.remote, false)
  const v4 = await run('v4')
  assert.equal(v4.metadata, true)
  assert.equal(v4.remote, true)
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
