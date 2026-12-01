import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useBackend } from '@/features/backend/backend-context'
import type { MateModelInfo } from '@/features/mates/mate-contract'
import { resolvePreviewSource } from '@/features/mate-render/mate-source'
import { useAlivingPreview } from '@/features/mate-render/use-aliving-preview'
import type { AlivingView } from '@/features/mate-render/aliving-view'
import { useAvatarModel } from '@/features/live2d/use-avatar-model'
import { Live2DFigure } from '@/features/live2d/components/Live2DFigure'
import {
  advanceExpression,
  createExpressionSchedule,
  nextExpressionDeadline,
  requestExpression,
  type ExpressionSchedule,
} from '@/features/live2d/expression-scheduler'
import { CALL_STAGE_GRADIENT, mateCallBackground, mateHeroPortrait } from '@/features/mates/artwork'
import { mateLineForState } from '@/features/mates/mate-lines'
import {
  DEFAULT_EXPRESSION_MAPPING,
  type MateReactionState,
} from '@/features/auth/login-backgrounds/desktop/desktop-config'
import {
  buildExpressionRequestForState,
  getDefaultLineForState,
  reactionBubbleDurationMs,
} from '@/features/auth/login-backgrounds/desktop/mate-reactions'
import { useReducedMotion } from '@/shared/lib/use-reduced-motion'
import { Button } from '@/shared/ui/Button'
import { QuarterRingSpinner } from '@/shared/ui/QuarterRingSpinner'
import type { VoiceSampleStatus } from './VoiceSampleButton'
import { VOICE_TALK_RENEW_MS } from '@/features/mate-render/mate-talking'
import { engineAllowlist } from '@/features/mate-render/engine-allowlist'
import { recordExpressionFile } from '@/features/mates/record-stills'
import '@/features/auth/login-backgrounds/desktop/desktop.css'

/**
 * How long the record face takes to settle on the model: expression 300 ms and its pose 500 ms (the v2 player), then the
 * hair's swing. The record still (scripts/render-record-stills.mjs) is the face after the same wait.
 */
const RECORD_FACE_SETTLE_MS = 1_000

export function MatePreview({
  mateId,
  model,
  scope,
  image,
  name,
  paused,
  ctaActive = false,
  audioStatus = 'idle',
  suppressSpeech = false,
  mode = 'detail',
  initialExpression = 'smile',
  overrideExpression,
  stageClassName,
  controlBar,
  onRetry,
  framing,
  pixelScale,
  stillImage,
  sceneBackground,
  outfit,
  talking = false,
  onSettled,
}: {
  mateId: string
  model?: MateModelInfo
  scope: string
  image?: string
  name: string
  paused: boolean
  ctaActive?: boolean
  audioStatus?: VoiceSampleStatus
  suppressSpeech?: boolean
  mode?: 'detail' | 'record'
  initialExpression?: 'smile' | 'celebrate'
  overrideExpression?: string | null
  stageClassName?: string
  controlBar?: ReactNode
  onRetry: () => void
  /** v2 camera for the stage size (layout px), e.g. to match another still (the my-mates card). */
  framing?: (width: number, height: number) => AlivingView
  /** v2 supersampling for small stages. */
  pixelScale?: number
  /**
   * Replaces the hero still (same view), e.g. the picked expression's still while the model is not drawn (reduced
   * motion). Undefined: the hero still.
   */
  stillImage?: string
  /**
   * The place behind the mate instead of her usual room (the connection record: the scene the call was in), shaded and
   * softly blurred for the text over it. On failure (or undefined) the usual room.
   */
  sceneBackground?: string
  /**
   * What the v2 model wears (a server outfit code; null/undefined: the default). The connection record passes the call's
   * outfit; `stillImage` should then be a still in that outfit.
   */
  outfit?: string | null
  /**
   * Her mouth moves (the model's talk motion) while true: the connection record's closing voice is playing (one value,
   * decided by the caller, as the call screen's mouth is: mate-talking.ts). Off ends it within a chunk.
   */
  talking?: boolean
  /**
   * Record mode: called once the stage is as it will stay — the model drawn and its face settled, or the picture shown
   * for good (no model, failed, reduced motion) — so the closing voice starts when she is seen, not while she loads.
   */
  onSettled?: () => void
}) {
  const { previewModelFactory } = useBackend()
  const reduced = useReducedMotion()
  // Reduced motion: no Live2D at all, the v2 still image stays (same as before for the Cubism preview).
  const effectiveModel = reduced ? undefined : model
  const { modelJsonUrl, engineUrl, playerUrl, reactionsUrl, format } = effectiveModel ?? {}
  // v2 (Aliving2D) -> shared AlivingRenderer; other model URLs -> the injected legacy stage factory (Cubism, or the
  // review workbench's image stage); no model / blocked engine URL -> v2 still image.
  const source = useMemo(
    () =>
      resolvePreviewSource(
        { modelJsonUrl, engineUrl, playerUrl, reactionsUrl, format },
        engineAllowlist(),
      ),
    [modelJsonUrl, engineUrl, playerUrl, reactionsUrl, format],
  )
  const legacy = useAvatarModel(source.kind === 'legacy' ? effectiveModel : undefined, scope, previewModelFactory)
  const alivingHostRef = useRef<HTMLDivElement>(null)
  const aliving = useAlivingPreview({
    source,
    hostRef: alivingHostRef,
    scope,
    paused,
    tracking: !reduced && !paused,
    framing,
    pixelScale,
    outfit,
  })
  const stage = legacy.stage
  const status = source.kind === 'aliving' ? aliving.status : legacy.status
  const retry = source.kind === 'aliving' ? aliving.retry : legacy.retry
  const setAlivingExpression = aliving.setExpression
  const setAlivingTalking = aliving.setTalking
  // Background: the scene (if any), else the usual room; a picture that fails is skipped, the violet gradient last.
  const [failedBackgrounds, setFailedBackgrounds] = useState<readonly string[]>([])
  const roomBackground = mateCallBackground(mateId).portrait
  const backgroundSrc = [sceneBackground, roomBackground].find(
    (url): url is string => Boolean(url) && !failedBackgrounds.includes(url!),
  )
  const sceneShown = Boolean(sceneBackground) && backgroundSrc === sceneBackground

  // Reaction state machine (reuses existing greet / idleLong / error lines & expressions)
  const [reactionState, setReactionState] = useState<MateReactionState>('idle')
  const [speechBubble, setSpeechBubble] = useState<string | null>(null)
  const reactionStateRef = useRef<MateReactionState>('idle')
  const scheduleRef = useRef<ExpressionSchedule>(createExpressionSchedule())
  const deadlineTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const bubbleTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const idleLongTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const emitReaction = useCallback((next: MateReactionState, showLine = true) => {
    reactionStateRef.current = next
    setReactionState(next)
    if (!showLine) return
    const line = mateLineForState(mateId, next, getDefaultLineForState)
    if (!line) return
    clearTimeout(bubbleTimerRef.current)
    setSpeechBubble(line)
    bubbleTimerRef.current = setTimeout(() => {
      setSpeechBubble(null)
    }, reactionBubbleDurationMs(line))
  }, [mateId])

  const isRecord = mode === 'record'
  const effectiveSuppressSpeech = suppressSpeech || status === 'error' || isRecord
  const canGreet = !effectiveSuppressSpeech && status !== 'loading'

  // Clear bubble and reset reaction state immediately if detail or model load fails
  useEffect(() => {
    if (!effectiveSuppressSpeech) return
    clearTimeout(bubbleTimerRef.current)
    reactionStateRef.current = 'idle'
    const frame = requestAnimationFrame(() => {
      setReactionState('idle')
      setSpeechBubble(null)
    })
    return () => cancelAnimationFrame(frame)
  }, [effectiveSuppressSpeech])

  // Initial greet once ready (or static idle); re-triggers after retry recovers from model error
  useEffect(() => {
    if (!canGreet) return
    const timer = setTimeout(() => {
      if (reactionStateRef.current === 'idle') {
        emitReaction('greet', true)
      }
    }, 650)
    return () => clearTimeout(timer)
  }, [canGreet, emitReaction])

  // 20s inactivity -> existing idleLong
  useEffect(() => {
    if (!canGreet) return
    const resetIdle = () => {
      clearTimeout(idleLongTimerRef.current)
      if (reactionStateRef.current === 'idleLong') {
        reactionStateRef.current = 'idle'
        setReactionState('idle')
      }
      idleLongTimerRef.current = setTimeout(() => {
        if (reactionStateRef.current === 'idle' || reactionStateRef.current === 'greet') {
          emitReaction('idleLong', true)
        }
      }, 20_000)
    }
    resetIdle()
    window.addEventListener('pointermove', resetIdle, { passive: true })
    window.addEventListener('keydown', resetIdle, { passive: true })
    window.addEventListener('pointerdown', resetIdle, { passive: true })
    return () => {
      clearTimeout(idleLongTimerRef.current)
      window.removeEventListener('pointermove', resetIdle)
      window.removeEventListener('keydown', resetIdle)
      window.removeEventListener('pointerdown', resetIdle)
    }
  }, [canGreet, emitReaction])

  // Voice sample playback error -> existing error reaction
  useEffect(() => {
    if (audioStatus === 'error' && !effectiveSuppressSpeech) {
      const frame = requestAnimationFrame(() => emitReaction('error', true))
      return () => cancelAnimationFrame(frame)
    }
  }, [audioStatus, effectiveSuppressSpeech, emitReaction])

  useEffect(() => {
    return () => {
      clearTimeout(bubbleTimerRef.current)
      clearTimeout(deadlineTimerRef.current)
    }
  }, [])

  // Cursor gaze tracking on the legacy Live2D stage (the v2 renderer tracks inside useAlivingPreview)
  useEffect(() => {
    stage?.setTracking(!reduced && !paused)
    return () => stage?.setTracking(false)
  }, [stage, reduced, paused])

  // Expression scheduling (smile during CTA hover/focus or voice playback; overrideExpression takes top priority)
  const smiling = ctaActive || audioStatus === 'playing'
  const trimmedOverride = overrideExpression?.trim() || ''
  const defaultRecordExpression = recordExpressionFile(initialExpression)
  const activeExpression = trimmedOverride || (isRecord ? defaultRecordExpression : smiling ? DEFAULT_EXPRESSION_MAPPING.greet : '')

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('capsule:mate-expression-change', {
        detail: { mateId, expression: activeExpression },
      }),
    )
  }, [mateId, activeExpression])

  useEffect(() => {
    if (status !== 'ready') return
    const applyExpression = stage
      ? (file: string | null) => stage.setExpression(file)
      : source.kind === 'aliving'
        ? setAlivingExpression
        : null
    if (!applyExpression) return
    clearTimeout(deadlineTimerRef.current)

    const scheduleStep = (now: number) => {
      const deadline = nextExpressionDeadline(scheduleRef.current)
      if (deadline === null) return
      deadlineTimerRef.current = setTimeout(() => {
        const tickNow = performance.now()
        const advanced = advanceExpression(scheduleRef.current, tickNow)
        scheduleRef.current = advanced.schedule
        if (advanced.command) applyExpression(advanced.command.file)
        scheduleStep(tickNow)
      }, Math.max(16, deadline - now))
    }

    const now = performance.now()
    const request = trimmedOverride
      ? { file: trimmedOverride, priority: 'state' as const, hold: 'sticky' as const }
      : isRecord
        ? {
            file: defaultRecordExpression,
            priority: 'state' as const,
            hold: 'sticky' as const,
          }
        : smiling
          ? { file: DEFAULT_EXPRESSION_MAPPING.greet, priority: 'state' as const, hold: 'sticky' as const }
          : buildExpressionRequestForState(reactionState, DEFAULT_EXPRESSION_MAPPING, speechBubble)
    const result = requestExpression(scheduleRef.current, request, now)
    scheduleRef.current = result.schedule
    if (result.command) applyExpression(result.command.file)
    scheduleStep(now)

    return () => clearTimeout(deadlineTimerRef.current)
  }, [stage, source.kind, setAlivingExpression, status, isRecord, defaultRecordExpression, trimmedOverride, smiling, reactionState, speechBubble])

  // Record mode: the model is set to the record face when it is ready, and that face eases in (expression, its pose, the
  // hair). The still already wears the settled face (record-stills.ts), so the model stays hidden until it has settled
  // and the swap changes nothing.
  const [recordFaceSettled, setRecordFaceSettled] = useState(false)
  useEffect(() => {
    if (!isRecord || status !== 'ready') return
    const timer = setTimeout(() => setRecordFaceSettled(true), RECORD_FACE_SETTLE_MS)
    return () => {
      clearTimeout(timer)
      setRecordFaceSettled(false)
    }
  }, [isRecord, status])

  const isAliving = source.kind === 'aliving'
  const showLive2D = (Boolean(stage) || isAliving) && status === 'ready' && (!isRecord || recordFaceSettled)

  // The mouth: the v2 renderer's (or a legacy stage's) talk motion while `talking`; closed when it ends or the screen goes.
  useEffect(() => {
    if (!talking || status !== 'ready') return
    if (stage) stage.setTalking?.(true)
    else setAlivingTalking(true)
    // The v2 stage caps one run of talking (AlivingRenderer TALK_CAP_MS) for a line typing in a hidden tab: renewed while a voice plays.
    const renew = setInterval(() => (stage ? stage.setTalking?.(true) : setAlivingTalking(true)), VOICE_TALK_RENEW_MS)
    return () => {
      clearInterval(renew)
      if (stage) stage.setTalking?.(false)
      else setAlivingTalking(false)
    }
  }, [talking, status, stage, setAlivingTalking])

  // The stage is final: drawn and settled, or the still for good (failed, reduced motion). No model yet is not final: the
  // detail may still be on its way (the caller's own wait covers a mate that never gets one). Once per mount.
  const settledRef = useRef(false)
  const stageFinal = isRecord && (showLive2D || status === 'error' || reduced)
  useEffect(() => {
    if (!stageFinal || settledRef.current) return
    settledRef.current = true
    onSettled?.()
  }, [stageFinal, onSettled])
  const fallbackSrc = stillImage ?? mateHeroPortrait(mateId, image)

  return (
    <div
      className={stageClassName ? `mate-detail-portrait ${stageClassName}` : 'mate-detail-portrait'}
      data-preview={status}
      data-mate-mode={showLive2D ? 'live2d' : 'static'}
      data-model-format={source.kind}
      data-expression={activeExpression || undefined}
      aria-label={`${name} 미리보기`}
      aria-busy={status === 'loading'}
      style={{ background: CALL_STAGE_GRADIENT }}
    >
      {/* Shared portrait room background (or the scene, `sceneBackground`); falls back to violet gradient */}
      {backgroundSrc && (
        <img
          key={backgroundSrc}
          src={backgroundSrc}
          alt=""
          aria-hidden="true"
          className={sceneShown ? 'desktop-mate-bg-img mate-scene-bg-img' : 'desktop-mate-bg-img'}
          draggable={false}
          onError={() => setFailedBackgrounds((list) => (list.includes(backgroundSrc) ? list : [...list, backgroundSrc]))}
        />
      )}
      {sceneShown && <div className="mate-scene-bg-shade" aria-hidden="true" />}

      {/* Static transparent portrait (v2 hero): shown first, while Live2D loads, on failure and under reduced motion.
          It stays under the fading-in Live2D layer and is hidden only once the crossfade is over (mates.css). */}
      {fallbackSrc && (
        <div className="mate-detail-fallback" data-hidden={showLive2D || undefined}>
          <img src={fallbackSrc} width={760} height={900} alt={name} className="mate-detail-fallback-img" draggable={false} />
        </div>
      )}

      {/* Legacy Live2D (Cubism) or review preview stage */}
      {stage && status !== 'error' && (
        <div className="mate-detail-live2d-slot" data-visible={showLive2D}>
          <Live2DFigure stage={stage} />
        </div>
      )}

      {/* v2 (Aliving2D) stage: the host must exist before the renderer boots, so it stays mounted while loading.
          Its camera reproduces the hero still's framing, so the crossfade is pixel-aligned. */}
      {isAliving && status !== 'error' && (
        <div className="mate-detail-live2d-slot" data-visible={showLive2D}>
          <div ref={alivingHostRef} className="mate-aliving-host" aria-hidden="true" />
        </div>
      )}

      {/* Detail mode: reaction speech bubble above control bar */}
      {!effectiveSuppressSpeech && (
        <div
          className="desktop-mate-bubble-slot mate-detail-bubble-slot"
          data-align="center"
          aria-live="polite"
          aria-atomic="true"
        >
          {speechBubble && (
            <div className="desktop-mate-bubble" role="status">
              {speechBubble}
            </div>
          )}
        </div>
      )}

      {/* Bottom-center translucent call control bar (VoiceSampleButton) */}
      {controlBar && <div className="mate-detail-control-bar">{controlBar}</div>}

      {/* The v2 path already shows the still image while loading, so it skips the spinner. */}
      {status === 'loading' && !isAliving && (
        <div className="mate-preview-status" role="status">
          <QuarterRingSpinner />
          <span>메이트를 불러오고 있어요.</span>
        </div>
      )}
      {/* Not a blocker: the still stays and connecting still works, so it is a polite status, not an alert. */}
      {status === 'error' && (
        <div className="mate-preview-status" role="status">
          <span>움직이는 모습을 불러오지 못했어요. 지금 상태로도 연결할 수 있어요.</span>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              retry()
              onRetry()
            }}
          >
            다시 시도
          </Button>
        </div>
      )}
    </div>
  )
}
