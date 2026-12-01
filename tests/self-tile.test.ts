import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyRecordingMouth, RECORDING_SYLLABLE_MS, recordingMouthLevel, recordingMouthSource, SELF_AVATAR_STAGE_OPTIONS, SELF_TILE_FRAME,
  parseSelfView, selfAvatarBackdrop, selfAvatarWanted, selfFaceFollowing, selfTilePlacement, selfTileView, selfViewShown,
} from '../src/features/mates/self-tile.ts'
import { toServerSettings } from '../src/features/mates/connection-settings-sync.ts'
import { CAMERA_BACKGROUND_CHOICES, CAMERA_BACKGROUND_IMAGES } from '../src/features/media/camera-backgrounds.ts'
import { measureFigure, type FigureSource, type Live2DFigureBounds } from '../src/features/live2d/live2d-stage.ts'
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

test('「보이는 모습」: camera off is always 「아바타」 (the choice kept), camera on is the choice', () => {
  for (const choice of ['camera', 'avatar'] as const) {
    assert.equal(selfViewShown({ cameraOn: false, choice }), 'avatar', choice)
    assert.equal(selfViewShown({ cameraOn: true, choice }), choice)
  }
  assert.equal(parseSelfView('avatar'), 'avatar')
  for (const value of [undefined, null, 'still', 1]) assert.equal(parseSelfView(value), 'camera', String(value))
  assert.deepEqual(toServerSettings({ selfView: 'avatar' }), {}, 'browser only: never sent to the server (30 refuses unknown keys)')
})

test('camera on with 「아바타」: the avatar loads and follows the face; the camera picture is not shown', () => {
  const avatarWanted = selfAvatarWanted({ cameraOn: true, choice: 'avatar', ...capable })
  assert.equal(avatarWanted, true)
  const view = selfTileView({ cameraOn: true, choice: 'avatar', avatarWanted, avatarStatus: 'ready' })
  assert.equal(view, 'avatar')
  assert.equal(selfFaceFollowing({ cameraOn: true, view }), true)
  assert.equal(selfTileView({ cameraOn: true, choice: 'avatar', avatarWanted, avatarStatus: 'loading' }), 'still', 'the still while it loads, not the camera')
  assert.equal(selfFaceFollowing({ cameraOn: true, view: 'still' }), false)
  // Camera off: the same avatar idles, nothing follows the face.
  assert.equal(selfFaceFollowing({ cameraOn: false, view: 'avatar' }), false)
  // 「내 모습」: the camera.
  assert.equal(selfAvatarWanted({ cameraOn: true, choice: 'camera', ...capable }), false)
  assert.equal(selfTileView({ cameraOn: true, choice: 'camera', avatarWanted: false, avatarStatus: 'missing' }), 'camera')
})

test('switching camera and 「보이는 모습」: camera ↔ avatar as the table says', () => {
  const steps: [boolean, 'camera' | 'avatar'][] = [[false, 'camera'], [true, 'camera'], [true, 'avatar'], [false, 'avatar'], [true, 'avatar'], [true, 'camera']]
  const sequence = steps.map(([cameraOn, choice]) => {
    const avatarWanted = selfAvatarWanted({ cameraOn, choice, ...capable })
    const view = selfTileView({ cameraOn, choice, avatarWanted, avatarStatus: avatarWanted ? 'ready' : 'missing' })
    return `${view}${selfFaceFollowing({ cameraOn, view }) ? '+face' : ''}`
  })
  assert.deepEqual(sequence, ['avatar', 'camera', 'avatar+face', 'avatar', 'avatar+face', 'camera'])
})

test('「아바타」 with reduced motion or a low-end device: the still, nothing follows the face', () => {
  for (const flags of [{ reducedMotion: true, lowEnd: false }, { reducedMotion: false, lowEnd: true }]) {
    const avatarWanted = selfAvatarWanted({ cameraOn: true, choice: 'avatar', ...flags })
    assert.equal(avatarWanted, false)
    const view = selfTileView({ cameraOn: true, choice: 'avatar', avatarWanted, avatarStatus: 'missing' })
    assert.equal(view, 'still')
    assert.equal(selfFaceFollowing({ cameraOn: true, view }), false)
  }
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

// Figures measured from the production models (/api/avatars, 2026-12-01: scale 1 · offset 0 · 0 for every avatar).
/** Haru (haru/v1/Haru.model3.json): declares a 「Head」 hit area. */
const HARU: Live2DFigureBounds = { canvasWidth: 2400, canvasHeight: 4500, top: 200.8, bottom: 4219.7, head: { top: 200.8, height: 700, centerX: 1184 } }
/** Hiyori (hiyori/v1/hiyori_pro_t11.model3.json): only a 「Body」 hit area, so the head is estimated. */
const HIYORI: Live2DFigureBounds = { canvasWidth: 2976, canvasHeight: 4175, top: 283.8, bottom: 4080.9, head: null }

/** Where a model-canvas y lands on the tile for a placement (the model is anchored at its canvas center). */
const tileY = (placement: { scale: number; centerY: number }, figure: Live2DFigureBounds, y: number) =>
  placement.centerY + (y - figure.canvasHeight / 2) * placement.scale

test('the 「나」 tile frames head and shoulders from the model: crown just under the title bar, upper body ~90% of the height', () => {
  for (const [tileWidth, tileHeight] of [[218, 129], [118, 65]]) {
    for (const figure of [HARU, HIYORI]) {
      const placement = selfTilePlacement(tileWidth, tileHeight, figure)
      const crown = tileY(placement, figure, figure.top)
      assert.ok(Math.abs(crown - SELF_TILE_FRAME.TOP_MARGIN * tileHeight) < 1e-6, 'a small margin above the crown, inside the body')
      assert.ok(crown > 0, 'the face is never under the title bar')
      const headHeight = figure.head?.height ?? (figure.bottom - figure.top) * SELF_TILE_FRAME.HEAD_SHARE
      const shown = SELF_TILE_FRAME.HEADS_SHOWN * headHeight * placement.scale
      assert.ok(Math.abs(shown / tileHeight - SELF_TILE_FRAME.FILL) < 1e-6, 'the upper body fills 90% of the height')
      assert.ok(tileY(placement, figure, figure.bottom) > tileHeight * 2, 'never the whole body (the legs are well below the tile)')
    }
  }
})

test('the head is centered: on the 「Head」 hit area, else on the canvas', () => {
  const haru = selfTilePlacement(218, 129, HARU)
  assert.ok(Math.abs(haru.centerX + (HARU.head!.centerX - HARU.canvasWidth / 2) * haru.scale - 109) < 1e-6)
  const hiyori = selfTilePlacement(218, 129, HIYORI)
  assert.equal(hiyori.centerX, 109)
})

test('Haru and Hiyori come out the same size: the head is about a third of the tile', () => {
  const head = (figure: Live2DFigureBounds) => {
    const placement = selfTilePlacement(218, 129, figure)
    return (figure.head?.height ?? (figure.bottom - figure.top) * SELF_TILE_FRAME.HEAD_SHARE) * placement.scale / 129
  }
  assert.ok(Math.abs(head(HARU) - head(HIYORI)) < 1e-9)
  assert.ok(head(HARU) > 0.35 && head(HARU) < 0.5, String(head(HARU)))
})

test('the server\'s picker framing (scale · offsets) never moves the 「나」 tile: the stage frames from the figure alone', () => {
  // The stage calls `frame(tileWidth, tileHeight, figure)`; nothing from the avatar's scale or offsets reaches it, so
  // production's 1 · 0 · 0 and a later adjusted value (or the mock's 2.2 · 54) frame the same.
  assert.equal(SELF_AVATAR_STAGE_OPTIONS.frame, selfTilePlacement)
  assert.equal(selfTilePlacement.length, 3)
  assert.deepEqual(selfTilePlacement(218, 129, HARU), selfTilePlacement(218, 129, structuredClone(HARU)))
})

/** A fake engine model: drawable boxes and hit areas in model canvas units. */
function source(boxes: { x: number; y: number; width: number; height: number }[], hitAreas: FigureSource['hitAreas'] = {}): FigureSource {
  return {
    originalWidth: 2400, originalHeight: 4500, hitAreas,
    getDrawableIDs: () => boxes.map((_, index) => `D${index}`),
    getDrawableBounds: (index) => boxes[index]!,
  }
}

test('measuring a figure: drawn top and bottom, and the 「Head」 hit area (any case)', () => {
  const boxes = [
    { x: 790, y: 200, width: 790, height: 700 }, // head
    { x: 735, y: 920, width: 960, height: 3300 }, // body
    { x: 0, y: 0, width: 0, height: 0 }, // an empty drawable
  ]
  const figure = measureFigure(source(boxes, { HitArea: { name: 'HEAD', index: 0 }, HitArea2: { name: 'Body', index: 1 } }))
  assert.deepEqual(figure, { canvasWidth: 2400, canvasHeight: 4500, top: 200, bottom: 4220, head: { top: 200, height: 700, centerX: 1185 } })
  assert.equal(measureFigure(source(boxes, { HitArea: { name: '', index: 0 } }))?.head, null, 'unnamed hit areas are not a head')
})

test('a figure that cannot be measured is null (the stage keeps the layout)', () => {
  assert.equal(measureFigure(source([])), null)
  assert.equal(measureFigure(source([{ x: 0, y: 0, width: 0, height: 0 }])), null)
  assert.equal(measureFigure({ ...source([]), getDrawableIDs: () => { throw new Error('destroyed') } }), null)
})

test('camera off: 「내 배경」 behind the avatar — 없음 soft episode blur, 흐림 stronger, a picture as it is (2026-12-01)', () => {
  const episode = '/episode.webp'
  const backdrop = (choice: (typeof CAMERA_BACKGROUND_CHOICES)[number]['id'], view: 'avatar' | 'still' | 'camera' = 'avatar', ep: string | null = episode) =>
    selfAvatarBackdrop({ view, choice, episode: ep ?? undefined, picture: CAMERA_BACKGROUND_IMAGES[choice] })
  assert.deepEqual(backdrop('none'), { src: episode, look: 'soft' }, '없음 keeps the old look')
  assert.deepEqual(backdrop('blur'), { src: episode, look: 'strong' })
  for (const choice of CAMERA_BACKGROUND_CHOICES.filter((item) => item.kind === 'image')) {
    assert.deepEqual(backdrop(choice.id), { src: CAMERA_BACKGROUND_IMAGES[choice.id], look: 'picture' }, choice.label)
    assert.deepEqual(backdrop(choice.id, 'avatar', null), { src: CAMERA_BACKGROUND_IMAGES[choice.id], look: 'picture' }, 'a picture needs no episode')
  }
  // Without an episode background there is nothing to blur.
  assert.equal(backdrop('none', 'avatar', null), null)
  assert.equal(backdrop('blur', 'avatar', null), null)
})

test('the backdrop never shows on camera; behind the still only once something other than 없음 is chosen', () => {
  for (const choice of CAMERA_BACKGROUND_CHOICES) {
    const picture = CAMERA_BACKGROUND_IMAGES[choice.id]
    assert.equal(selfAvatarBackdrop({ view: 'camera', choice: choice.id, episode: '/e.webp', picture }), null, choice.label)
  }
  assert.equal(selfAvatarBackdrop({ view: 'still', choice: 'none', episode: '/e.webp', picture: null }), null, 'the still as before')
  assert.deepEqual(selfAvatarBackdrop({ view: 'still', choice: 'blur', episode: '/e.webp', picture: null }), { src: '/e.webp', look: 'strong' })
})
