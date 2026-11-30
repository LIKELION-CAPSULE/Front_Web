import { useEffect, useRef } from 'react'
import type { ModelInfo } from '@/shared/api/types'
import { Live2DFigure } from '@/features/live2d/components/Live2DFigure'
import { Live2DStage } from '@/features/live2d/live2d-stage'
import type { SessionModelFactory } from '@/features/live2d/session-model'
import { useAvatarModel } from '@/features/live2d/use-avatar-model'
import { useReducedMotion } from '@/shared/lib/use-reduced-motion'
import { AVATAR_POSTER_HOLD_MS } from '../avatar-preview-state'

/**
 * A selection that changes again within this time never creates the model's WebGL context (arrow keys held, quick
 * clicks through the rail). The model already on screen covers the wait.
 */
export const AVATAR_PREVIEW_DELAY_MS = 160

/** A stage that draws its held start frame (the poster's picture) until `play()` (live2d-stage.ts `holdStart`). */
const createHeldStage: SessionModelFactory = (url, layout) =>
  new Live2DStage(url, layout, new URL(import.meta.env.BASE_URL, location.href).href, { holdStart: true })


/**
 * Owns one avatar's Live2D preview; it never borrows the study companion's model. Mounted with a key per avatar, so
 * unmounting fully releases the model (WebGL context, textures, ticker). `onShown` reports once the model is drawn (it
 * starts fading in), so the picker lets its stand-in still go once the model is in. `leaving`: the model fades out quickly
 * before the picker releases it (never on screen with the next avatar). `poster`: the picker shows this avatar's poster
 * (its start frame, pre-rendered) under the model, so the model starts on that exact frame, holds it while it fades in
 * over the poster and only then starts moving (AVATAR_POSTER_HOLD_MS).
 */
export function AvatarModelPreview({ model, avatarKey, leaving = false, poster = false, onShown, onFailed }: {
  model: ModelInfo
  poster?: boolean
  /** Which choice this is (`data-avatar`, for checks that two avatars are never visible together). */
  avatarKey?: string
  /** The model being replaced: kept drawn (no status UI) until the new one is shown. */
  leaving?: boolean
  onShown?: () => void
  /** The model failed: the picker keeps the avatar's still (its stand-in) and surfaces retry under the name. */
  onFailed?: (retry: () => void) => void
}) {
  const { stage, status, retry } = useAvatarModel(model, '', poster ? createHeldStage : undefined, AVATAR_PREVIEW_DELAY_MS)
  const failed = status === 'error'
  const reduced = useReducedMotion()
  const shownRef = useRef(onShown)
  const failedRef = useRef(onFailed)
  useEffect(() => { shownRef.current = onShown; failedRef.current = onFailed }, [onShown, onFailed])

  useEffect(() => {
    stage?.setTracking(!reduced && !leaving)
    return () => stage?.setTracking(false)
  }, [stage, reduced, leaving])

  useEffect(() => {
    if (status === 'ready' && !leaving) shownRef.current?.()
  }, [status, leaving])

  // Held on the poster's frame while it fades in over the poster; then it moves (a leaving model just starts).
  useEffect(() => {
    if (!stage || status !== 'ready') return
    const timer = setTimeout(() => stage.play?.(), leaving ? 0 : AVATAR_POSTER_HOLD_MS)
    return () => clearTimeout(timer)
  }, [stage, status, leaving])

  useEffect(() => {
    if (failed && !leaving) failedRef.current?.(retry)
  }, [failed, leaving, retry])

  return <div className="avatar-picker-model" data-status={status} data-leaving={leaving || undefined} data-avatar={avatarKey} aria-busy={status === 'loading'}>
    {stage && <Live2DFigure stage={stage} />}
    {/* Loading: the picker's still stands in (AvatarDial); said to screen readers here. */}
    {!leaving && !failed && !stage && <div className="sr-only" role="status">아바타를 불러오고 있어요.</div>}
  </div>
}
