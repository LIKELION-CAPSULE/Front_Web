import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyRecordingMouth, RECORDING_SYLLABLE_MS, recordingMouthLevel, recordingMouthSource, SELF_AVATAR_STAGE_OPTIONS, selfAvatarWanted, selfTileView,
} from '../src/features/mates/self-tile.ts'
import { localAvatarFigure, localAvatarItems } from '../src/features/local-demo/local-avatars.ts'

const capable = { reducedMotion: false, lowEnd: false }

test('camera on shows the camera and never loads the avatar', () => {
  assert.equal(selfAvatarWanted({ cameraOn: true, ...capable }), false)
  for (const avatarStatus of ['missing', 'loading', 'ready', 'error'] as const) {
    assert.equal(selfTileView({ cameraOn: true, avatarWanted: false, avatarStatus }), 'camera')
  }
})

test('camera off shows the Live2D avatar once it is ready, the still before and if it fails', () => {
  const avatarWanted = selfAvatarWanted({ cameraOn: false, ...capable })
  assert.equal(avatarWanted, true)
  assert.equal(selfTileView({ cameraOn: false, avatarWanted, avatarStatus: 'ready' }), 'avatar')
  assert.equal(selfTileView({ cameraOn: false, avatarWanted, avatarStatus: 'loading' }), 'still')
  assert.equal(selfTileView({ cameraOn: false, avatarWanted, avatarStatus: 'error' }), 'still')
  assert.equal(selfTileView({ cameraOn: false, avatarWanted, avatarStatus: 'missing' }), 'still')
})

test('turning the camera on and off switches between camera and avatar', () => {
  const sequence = [false, true, false].map((cameraOn) => {
    const avatarWanted = selfAvatarWanted({ cameraOn, ...capable })
    return selfTileView({ cameraOn, avatarWanted, avatarStatus: avatarWanted ? 'ready' : 'missing' })
  })
  assert.deepEqual(sequence, ['avatar', 'camera', 'avatar'])
})

test('reduced motion or a low-end device keeps the still and loads nothing', () => {
  for (const flags of [{ reducedMotion: true, lowEnd: false }, { reducedMotion: false, lowEnd: true }]) {
    const avatarWanted = selfAvatarWanted({ cameraOn: false, ...flags })
    assert.equal(avatarWanted, false)
    assert.equal(selfTileView({ cameraOn: false, avatarWanted, avatarStatus: 'ready' }), 'still')
  }
})

test('the avatar stage is capped below the mate (frames and pixels)', () => {
  assert.ok(SELF_AVATAR_STAGE_OPTIONS.maxFps <= 30)
  assert.ok(SELF_AVATAR_STAGE_OPTIONS.maxResolution <= 2)
})

test('recording mouth: a big 「O」 then a small 「o」, each opening and closing, within 0–1', () => {
  const at = (syllable: number, phase: number) => recordingMouthLevel((syllable + phase) * RECORDING_SYLLABLE_MS)
  assert.equal(at(0, 0), 0)
  assert.ok(Math.abs(at(0, 0.5) - 0.9) < 1e-9, 'big O')
  assert.ok(Math.abs(at(1, 0.5) - 0.45) < 1e-9, 'small o')
  assert.ok(at(0, 0.98) < 0.1, 'closes before the next syllable')
  for (let ms = 0; ms < 3000; ms += 7) {
    const level = recordingMouthLevel(ms)
    assert.ok(level >= 0 && level <= 1, String(ms))
  }
  assert.equal(recordingMouthLevel(-5), 0)
  assert.equal(recordingMouthLevel(Number.NaN), 0)
})

test('the mouth source counts from the start of the recording', () => {
  let now = 1000
  const source = recordingMouthSource(1000, () => now)
  assert.equal(source(), 0)
  now = 1000 + RECORDING_SYLLABLE_MS / 2
  assert.ok(Math.abs(source() - 0.9) < 1e-9)
})

test('recording turns the avatar mouth on, its end turns it off; a stage without a mouth source is left alone', () => {
  const sources: ((() => number | null) | null)[] = []
  const stage = { setMouthSource: (source: (() => number | null) | null) => { sources.push(source) } }
  let now = 0
  const stop = applyRecordingMouth(stage, true, () => now)
  assert.equal(typeof sources.at(-1), 'function')
  now = RECORDING_SYLLABLE_MS / 2
  assert.ok((sources.at(-1)!() ?? 0) > 0.5, 'the mouth opens while recording')
  stop()
  assert.equal(sources.at(-1), null, 'released when recording stops or the stage goes')
  applyRecordingMouth(stage, false)()
  assert.deepEqual(sources.slice(-2), [null, null])
  assert.doesNotThrow(() => applyRecordingMouth({}, true)())
  assert.doesNotThrow(() => applyRecordingMouth(null, true)())
})

test('local mock connections carry the chosen avatar figure like the backend (16 · 17 avatar)', () => {
  const items = localAvatarItems()
  const second = localAvatarFigure(items[1]!.id)
  assert.equal(second.id, items[1]!.id)
  assert.equal(second.modelJsonUrl, items[1]!.model!.modelJsonUrl)
  assert.match(second.modelJsonUrl ?? '', /\.model3\.json$/)
  assert.equal(localAvatarFigure(undefined).id, items[0]!.id)
  assert.equal(localAvatarFigure(-1).id, items[0]!.id)
})
