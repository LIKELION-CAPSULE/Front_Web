import assert from 'node:assert/strict'
import test from 'node:test'
import { readVideoPipOptions, videoPipActive, VIDEO_PIP_DEFAULTS } from '../src/features/mates/video-pip.ts'
import { coverCrop, wrapLines } from '../src/features/mates/video-pip-scene.ts'

function memoryStore() {
  const map = new Map<string, string>()
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value) },
    removeItem: (key: string) => { map.delete(key) },
  }
}

test('video PiP spike: off unless the build allows it, whatever the address says', () => {
  const store = memoryStore()
  assert.equal(readVideoPipOptions('?safariPip=1', store, false).mode, 'off')
  assert.equal(store.map.size, 0)
  assert.equal(readVideoPipOptions('', store, true).mode, 'off')
})

test('video PiP spike: ?safariPip=1 is kept for the tab (the call page has no query), ?safariPip=0 forgets it', () => {
  const store = memoryStore()
  assert.deepEqual(readVideoPipOptions('?safariPip=1', store, true), { mode: 'fallback', ...VIDEO_PIP_DEFAULTS })
  assert.equal(readVideoPipOptions('', store, true).mode, 'fallback')
  assert.equal(readVideoPipOptions('?safariPip=force&pipFps=15&pipCapture=auto&pipScale=1&pipLive=1', store, true).mode, 'force')
  assert.deepEqual(readVideoPipOptions('', store, true), { mode: 'force', fps: 15, capture: 'auto', scale: 1, live: true })
  assert.equal(readVideoPipOptions('?safariPip=0', store, true).mode, 'off')
  assert.equal(readVideoPipOptions('', store, true).mode, 'off')
})

test('video PiP spike: numbers are clamped, nonsense falls back', () => {
  const store = memoryStore()
  const options = readVideoPipOptions('?safariPip=1&pipFps=120&pipScale=9&pipCapture=x', store, true)
  assert.equal(options.fps, 30)
  assert.equal(options.scale, 2)
  assert.equal(options.capture, 'manual')
  assert.equal(readVideoPipOptions('?safariPip=1&pipFps=abc', memoryStore(), true).fps, VIDEO_PIP_DEFAULTS.fps)
})

test('video PiP spike: used only without Document PiP (fallback), or always (force); never when unsupported', () => {
  assert.equal(videoPipActive('fallback', false, true), true)
  assert.equal(videoPipActive('fallback', true, true), false)
  assert.equal(videoPipActive('force', true, true), true)
  assert.equal(videoPipActive('force', false, false), false)
  assert.equal(videoPipActive('off', false, true), false)
})

test('video PiP scene: lines wrap at spaces, long words by character, overflow ends with …', () => {
  const measure = (value: string) => [...value].length * 10
  assert.deepEqual(wrapLines('가나다 라마바 사아', 70, measure, 3), ['가나다 라마바', '사아'])
  assert.deepEqual(wrapLines('가나다라마바사아자차', 40, measure, 3), ['가나다라', '마바사아', '자차'])
  const cut = wrapLines('하나 둘 셋 넷 다섯 여섯 일곱 여덟', 50, measure, 2)
  assert.equal(cut.length, 2)
  assert.ok(cut[1]!.endsWith('…'))
  assert.ok(measure(cut[1]!) <= 50)
  assert.deepEqual(wrapLines('   ', 50, measure, 2), [])
})

test('video PiP scene: a landscape stage crops to the portrait frame across its middle, top kept', () => {
  const crop = coverCrop(1000, 800, 320, 400, 0)
  assert.equal(crop.sh, 800)
  assert.equal(crop.sw, 640)
  assert.equal(crop.sx, 180)
  assert.equal(crop.sy, 0)
})
