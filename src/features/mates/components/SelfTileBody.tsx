import { useEffect, useState, type ReactNode } from 'react'
import type { ModelInfo } from '@/shared/api/types'
import { SelfCameraView } from '@/features/media/components/SelfCameraView'
import type { CameraBackgroundId } from '@/features/media/camera-backgrounds'
import { Live2DFigure } from '@/features/live2d/components/Live2DFigure'
import { Live2DStage } from '@/features/live2d/live2d-stage'
import type { SessionModelFactory } from '@/features/live2d/session-model'
import { useAvatarModel } from '@/features/live2d/use-avatar-model'
import { canPrefetchModels } from '@/features/live2d/model-prefetch'
import { useReducedMotion } from '@/shared/lib/use-reduced-motion'
import { applyRecordingMouth, SELF_AVATAR_STAGE_OPTIONS, selfAvatarWanted, selfTileFraming, selfTileView } from '../self-tile'

/** The 「나」 avatar's own stage: capped frames and pixels, so it costs little beside the mate. */
const createSelfAvatarStage: SessionModelFactory = (url, layout) =>
  new Live2DStage(url, layout, new URL(import.meta.env.BASE_URL, location.href).href, SELF_AVATAR_STAGE_OPTIONS)

/**
 * The 「나」 tile's body (self-tile.ts): the camera with its background, or — camera off — the user's Live2D avatar
 * idling over the episode's background, blurred. The avatar model exists only while the camera is off; turning the
 * camera on, leaving the call or unmounting releases it (WebGL context, textures, ticker: useAvatarModel → destroy).
 * Its frames stop with the tab hidden (the ticker runs on animation frames).
 */
export function SelfTileBody({ camera, cameraBackground, onBackgroundFallback, avatar, recording, background, still }: {
  camera: MediaStream | null
  cameraBackground: CameraBackgroundId
  onBackgroundFallback: () => void
  /** The connection's avatar figure (16 · 17 `avatar`). */
  avatar: ModelInfo | undefined
  /** 누르고 말하기 is recording: the avatar's mouth moves. */
  recording: boolean
  /** The episode's background (the mate stage's picture). */
  background?: string
  /** The still shown while the avatar loads, when it fails, or instead of it. */
  still: ReactNode
}) {
  const reducedMotion = useReducedMotion()
  const [lowEnd] = useState(() => !canPrefetchModels())
  const wanted = selfAvatarWanted({ cameraOn: !!camera, reducedMotion, lowEnd })
  const { stage, status } = useAvatarModel(wanted && avatar ? selfTileFraming(avatar) : undefined, 'self-tile', createSelfAvatarStage)
  const view = selfTileView({ cameraOn: !!camera, avatarWanted: wanted, avatarStatus: status })

  useEffect(() => applyRecordingMouth(stage, recording), [stage, recording])

  if (camera) return <SelfCameraView stream={camera} background={cameraBackground} label="내 카메라 미리보기" onFallback={onBackgroundFallback} />
  return (
    <>
      {view === 'avatar' && background && <img className="connection-self-avatar-bg" src={background} alt="" aria-hidden="true" />}
      {stage && <div className="connection-self-avatar" data-speaking={recording || undefined}><Live2DFigure stage={stage} /></div>}
      {view === 'still' && still}
      {view === 'avatar' && <span className="sr-only">내 아바타</span>}
    </>
  )
}
