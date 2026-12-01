import { useEffect, useState, type ReactNode } from 'react'
import type { ModelInfo } from '@/shared/api/types'
import { SelfCameraView } from '@/features/media/components/SelfCameraView'
import { CAMERA_BACKGROUND_IMAGES, virtualBackgroundSupported, type CameraBackgroundId } from '@/features/media/camera-backgrounds'
import { Live2DFigure } from '@/features/live2d/components/Live2DFigure'
import { Live2DStage } from '@/features/live2d/live2d-stage'
import type { SessionModelFactory } from '@/features/live2d/session-model'
import { useAvatarModel } from '@/features/live2d/use-avatar-model'
import { canPrefetchModels } from '@/features/live2d/model-prefetch'
import { useReducedMotion } from '@/shared/lib/use-reduced-motion'
import { FaceFollower } from '@/features/live2d/face-follow'
import { useMedia } from '@/features/media/media-context'
import {
  applyRecordingMouth, SELF_AVATAR_STAGE_OPTIONS, selfAvatarBackdrop, selfAvatarWanted, selfFaceFollowing, selfTileView, type SelfViewChoice,
} from '../self-tile'

/** The 「나」 avatar's own stage: capped frames and pixels, so it costs little beside the mate. */
const createSelfAvatarStage: SessionModelFactory = (url, layout) =>
  new Live2DStage(url, layout, new URL(import.meta.env.BASE_URL, location.href).href, SELF_AVATAR_STAGE_OPTIONS)

/**
 * The 「나」 tile's body (self-tile.ts): the camera with its background, or the user's Live2D avatar over the chosen
 * backdrop (「내 배경」, self-tile.ts `selfAvatarBackdrop`) — idling with the camera off, following the face with the
 * camera on and 「아바타」 chosen (the camera's picture is not drawn then). The avatar model exists only while it is
 * shown; showing the camera, leaving the call or unmounting releases it (WebGL context, textures, ticker:
 * useAvatarModel → destroy). Its frames stop with the tab hidden (the ticker runs on animation frames), and so does
 * the face detector (MediaProvider samples only while the call is visible).
 */
export function SelfTileBody({ camera, selfView, cameraBackground, onBackgroundFallback, avatar, recording, background, still }: {
  camera: MediaStream | null
  /** 「보이는 모습」 with the camera on (settings `selfView`). */
  selfView: SelfViewChoice
  cameraBackground: CameraBackgroundId
  onBackgroundFallback: () => void
  /** The connection's avatar figure (16 · 17 `avatar`). */
  avatar: ModelInfo | undefined
  /** 누르고 말하기 is recording: the avatar's mouth moves. */
  recording: boolean
  /** The episode's background (the mate stage's picture): the backdrop for 없음 and 흐림. */
  background?: string
  /** The still shown while the avatar loads, when it fails, or instead of it. */
  still: ReactNode
}) {
  const reducedMotion = useReducedMotion()
  const [lowEnd] = useState(() => !canPrefetchModels())
  const cameraOn = !!camera
  const wanted = selfAvatarWanted({ cameraOn, choice: selfView, reducedMotion, lowEnd })
  const { stage, status } = useAvatarModel(wanted ? avatar : undefined, 'self-tile', createSelfAvatarStage)
  const view = selfTileView({ cameraOn, choice: selfView, avatarWanted: wanted, avatarStatus: status })
  const following = selfFaceFollowing({ cameraOn, view })
  const { faceTracking } = useMedia()
  // Where a virtual background cannot run, the choice still shows behind the avatar; the camera stays as it is.
  const [supported] = useState(() => virtualBackgroundSupported())
  const backdrop = selfAvatarBackdrop({ view, choice: cameraBackground, episode: background, picture: CAMERA_BACKGROUND_IMAGES[cameraBackground] })

  useEffect(() => applyRecordingMouth(stage, recording), [stage, recording])
  // Following the face: the detector's samples go through the follower, read by the stage every frame it draws.
  useEffect(() => {
    if (!following || !stage?.setFaceSource) return
    const follower = new FaceFollower()
    // Dev only (dropped from builds): the latest sample and drawn values, for checking the following by hand.
    const debug: Record<string, unknown> | null = import.meta.env.DEV ? {} : null
    if (debug) (window as { __capsuleSelfFace?: Record<string, unknown> }).__capsuleSelfFace = debug
    const stop = faceTracking.follow((pose, at) => {
      follower.push(pose, at)
      if (debug) Object.assign(debug, { pose, at, lag: performance.now() - at, samples: ((debug.samples as number | undefined) ?? 0) + 1 })
    })
    stage.setFaceSource(() => {
      const value = follower.read(performance.now())
      if (debug) debug.params = value
      return value
    })
    // Stopping (the camera off, another view) fades back to idle like a lost face; the next source replaces this one.
    return () => { stop(); follower.push(null, performance.now()) }
  }, [following, stage, faceTracking])

  if (view === 'camera' && camera) return <SelfCameraView stream={camera} background={supported ? cameraBackground : 'none'} label="내 카메라 미리보기" onFallback={onBackgroundFallback} />
  return (
    <>
      {backdrop && <img className="connection-self-avatar-bg" data-backdrop={backdrop.look} src={backdrop.src} alt="" aria-hidden="true" />}
      {stage && <div className="connection-self-avatar" data-speaking={recording || undefined}><Live2DFigure stage={stage} /></div>}
      {view === 'still' && still}
      {view === 'avatar' && <span className="sr-only">내 아바타</span>}
    </>
  )
}
