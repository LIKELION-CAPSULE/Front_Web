import type { Live2DFigureBounds, Live2DFramePlacement } from '../live2d/live2d-stage.ts'
import type { CameraBackgroundId } from '../media/camera-backgrounds.ts'

/*
 * What the call screen's 「나」 tile shows (user decisions 2026-12-01; 「보이는 모습」 in the dock's 「내 화면」 panel):
 *
 * | camera on, 「내 모습」 (default) | the camera (+ the chosen virtual background, media/camera-backgrounds.ts)          |
 * | camera on, 「아바타」            | the user's Live2D avatar following their face (head, blinks, mouth; live2d/face-follow.ts) |
 * |                                  | over the chosen backdrop (below); the camera's picture is never drawn             |
 * | camera off                       | the avatar, idling (breath, blink), over the backdrop: 「아바타」 whatever was chosen |
 * | avatar loading or failed         | the still (profile image) as before                                               |
 * | reduced motion, low-end          | the still; the avatar is never loaded (so nothing follows the face either)        |
 *
 * The face is only read (media/face-tracking.ts) while the avatar shows with the camera on; losing it fades the avatar
 * back to its idle motion. While 누르고 말하기 records, the avatar's mouth opens and closes in a simple 「O o」 rhythm
 * (not the microphone level); while it follows the face, the user's own mouth wins.
 */

export type SelfTileView = 'camera' | 'avatar' | 'still'
export type SelfAvatarStatus = 'missing' | 'loading' | 'ready' | 'error'
/** 「보이는 모습」: with the camera on, the camera (「내 모습」) or the avatar (「아바타」). A browser setting. */
export type SelfViewChoice = 'camera' | 'avatar'
export const SELF_VIEW_CHOICES: readonly { value: SelfViewChoice; label: string }[] = [
  { value: 'camera', label: '내 모습' },
  { value: 'avatar', label: '아바타' },
]
export const DEFAULT_SELF_VIEW: SelfViewChoice = 'camera'

export function parseSelfView(value: unknown): SelfViewChoice {
  return value === 'avatar' || value === 'camera' ? value : DEFAULT_SELF_VIEW
}

/** What 「보이는 모습」 is now: the choice with the camera on; 「아바타」 (fixed, the choice kept) with it off. */
export function selfViewShown({ cameraOn, choice }: { cameraOn: boolean; choice: SelfViewChoice }): SelfViewChoice {
  return cameraOn ? choice : 'avatar'
}

/** Whether the avatar model may be loaded now: shown instead of the camera, motion allowed and a capable device. */
export function selfAvatarWanted({ cameraOn, choice = DEFAULT_SELF_VIEW, reducedMotion, lowEnd }: {
  cameraOn: boolean
  choice?: SelfViewChoice
  reducedMotion: boolean
  lowEnd: boolean
}) {
  return selfViewShown({ cameraOn, choice }) === 'avatar' && !reducedMotion && !lowEnd
}

export function selfTileView({ cameraOn, choice = DEFAULT_SELF_VIEW, avatarWanted, avatarStatus }: {
  cameraOn: boolean
  choice?: SelfViewChoice
  avatarWanted: boolean
  avatarStatus: SelfAvatarStatus
}): SelfTileView {
  if (selfViewShown({ cameraOn, choice }) === 'camera') return 'camera'
  return avatarWanted && avatarStatus === 'ready' ? 'avatar' : 'still'
}

/** The avatar follows the face only while it shows with the camera on. */
export function selfFaceFollowing({ cameraOn, view }: { cameraOn: boolean; view: SelfTileView }) {
  return cameraOn && view === 'avatar'
}

/** How the backdrop is drawn (connections.css `.connection-self-avatar-bg[data-backdrop]`). */
export type SelfBackdropLook = 'soft' | 'strong' | 'picture'
export type SelfBackdrop = { src: string; look: SelfBackdropLook }

/**
 * The 「내 배경」 behind the avatar, with the camera off or 「아바타」 chosen (user decision 2026-12-01: the same choice as
 * the camera's virtual background, so it shows without a camera too):
 *
 * | 없음        | the episode's background, softly blurred (as before)   | `soft`    |
 * | 흐림        | the episode's background, blurred more                 | `strong`  |
 * | a picture   | that picture, sharp                                    | `picture` |
 *
 * With the avatar shown, and also behind the still once something other than 없음 is chosen (reduced motion, a
 * low-end device, the avatar loading); without an episode background 없음 and 흐림 show none.
 */
export function selfAvatarBackdrop({ view, choice, episode, picture }: {
  view: SelfTileView
  choice: CameraBackgroundId
  /** The episode's background (the mate stage's picture). */
  episode: string | undefined
  /** The chosen picture background (camera-backgrounds.ts `CAMERA_BACKGROUND_IMAGES`), `null` for 없음 and 흐림. */
  picture: string | null
}): SelfBackdrop | null {
  if (view === 'camera' || (view === 'still' && choice === 'none')) return null
  if (picture) return { src: picture, look: 'picture' }
  if (!episode) return null
  return { src: episode, look: choice === 'blur' ? 'strong' : 'soft' }
}

/**
 * The 「나」 avatar is a small second model beside the mate: 30 frames a second, at most 1.5 device pixels, framed on its
 * head and shoulders (`selfTilePlacement`, below).
 */
export const SELF_AVATAR_STAGE_OPTIONS = { maxFps: 30, maxResolution: 1.5, frame: selfTilePlacement } as const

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

/**
 * The 「나」 tile's head-and-shoulders framing, from the model itself (not the server's `scale`/`offset`, which frame the
 * avatar picker's 4:5 preview — production sends 1 · 0 · 0 for every avatar, which showed the whole body small with
 * the head cut off under the title bar, 2026-12-01):
 * - the upper body, from the crown down to `HEADS_SHOWN` head heights (above the waist), fills `FILL` of the tile's
 *   height, with `TOP_MARGIN` of the height above the crown, like the mate stage;
 * - the head is the model's 「Head」 hit area when it has one, else `HEAD_SHARE` of the drawn height (a full-body
 *   figure);
 * - centered on the head (the canvas center without a head area).
 */
export const SELF_TILE_FRAME = { FILL: 0.9, TOP_MARGIN: 0.05, HEADS_SHOWN: 2.1, HEAD_SHARE: 0.18 } as const

export function selfTilePlacement(tileWidth: number, tileHeight: number, figure: Live2DFigureBounds): Live2DFramePlacement {
  const { FILL, TOP_MARGIN, HEADS_SHOWN, HEAD_SHARE } = SELF_TILE_FRAME
  const headHeight = figure.head?.height ?? (figure.bottom - figure.top) * HEAD_SHARE
  const crown = Math.min(figure.top, figure.head?.top ?? figure.top)
  const scale = (FILL * tileHeight) / (HEADS_SHOWN * headHeight)
  const centerX = figure.head?.centerX ?? figure.canvasWidth / 2
  return {
    scale,
    centerX: tileWidth / 2 + (figure.canvasWidth / 2 - centerX) * scale,
    centerY: TOP_MARGIN * tileHeight + (figure.canvasHeight / 2 - crown) * scale,
  }
}
