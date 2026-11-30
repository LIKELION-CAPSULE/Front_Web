/*
 * What the call screen's 「나」 tile shows (user decision 2026-12-01):
 *
 * | camera on                | the camera (+ the chosen virtual background, media/camera-backgrounds.ts)       |
 * | camera off               | the user's Live2D avatar, idling (breath, blink), over the episode's background, blurred |
 * | avatar loading or failed | the still (profile image) as before                                            |
 * | reduced motion, low-end  | the still; the avatar is never loaded                                          |
 *
 * While 누르고 말하기 records, the avatar's mouth opens and closes in a simple 「O o」 rhythm (not the microphone level).
 */

export type SelfTileView = 'camera' | 'avatar' | 'still'
export type SelfAvatarStatus = 'missing' | 'loading' | 'ready' | 'error'

/** Whether the avatar model may be loaded now: only with the camera off, motion allowed and a capable device. */
export function selfAvatarWanted({ cameraOn, reducedMotion, lowEnd }: { cameraOn: boolean; reducedMotion: boolean; lowEnd: boolean }) {
  return !cameraOn && !reducedMotion && !lowEnd
}

export function selfTileView({ cameraOn, avatarWanted, avatarStatus }: { cameraOn: boolean; avatarWanted: boolean; avatarStatus: SelfAvatarStatus }): SelfTileView {
  if (cameraOn) return 'camera'
  return avatarWanted && avatarStatus === 'ready' ? 'avatar' : 'still'
}

/** The 「나」 avatar is a small second model beside the mate: 30 frames a second, at most 1.5 device pixels. */
export const SELF_AVATAR_STAGE_OPTIONS = { maxFps: 30, maxResolution: 1.5 } as const

/** One syllable of the recording mouth, in ms. */
export const RECORDING_SYLLABLE_MS = 200

/**
 * The mouth while recording: syllables of a big 「O」 then a small 「o」, each opening and closing (0–1, `ParamMouthOpenY`).
 * `elapsedMs` counts from the start of the recording.
 */
export function recordingMouthLevel(elapsedMs: number) {
  if (!(elapsedMs >= 0)) return 0
  const syllable = Math.floor(elapsedMs / RECORDING_SYLLABLE_MS)
  const phase = (elapsedMs % RECORDING_SYLLABLE_MS) / RECORDING_SYLLABLE_MS
  const size = syllable % 2 === 0 ? 0.9 : 0.45
  return size * Math.sin(Math.PI * phase)
}

/** The stage's mouth source for a recording that started at `startedAt` (performance.now() ms). */
export function recordingMouthSource(startedAt: number, now: () => number = () => performance.now()) {
  return () => recordingMouthLevel(now() - startedAt)
}

type MouthStage = { setMouthSource?(source: (() => number | null) | null): void }

/**
 * Starts or stops the recording mouth on the avatar stage (Cubism `setMouthSource`); returns the cleanup that stops
 * it. A stage without a mouth source is left alone.
 */
export function applyRecordingMouth(stage: MouthStage | null, recording: boolean, now: () => number = () => performance.now()) {
  if (!stage?.setMouthSource) return () => {}
  stage.setMouthSource(recording ? recordingMouthSource(now(), now) : null)
  return () => stage.setMouthSource?.(null)
}

/** How much closer the 「나」 tile frames the avatar than the avatar picker (a short, wide tile: head and shoulders). */
export const SELF_TILE_ZOOM = 1.45

/**
 * The avatar's picker framing (16 · 17 `avatar` scale and offsets) zoomed for the 「나」 tile. The vertical offset grows
 * with the scale so the face keeps its place near the top.
 */
export function selfTileFraming<T extends { scale?: number; offsetX?: number; offsetY?: number }>(model: T): T {
  const scale = typeof model.scale === 'number' && model.scale > 0 ? model.scale : 1
  const offsetY = typeof model.offsetY === 'number' && Number.isFinite(model.offsetY) ? model.offsetY : 0
  return { ...model, scale: scale * SELF_TILE_ZOOM, offsetY: offsetY * SELF_TILE_ZOOM }
}
