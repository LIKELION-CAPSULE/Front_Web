import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { AlivingRenderer } from './AlivingRenderer'
import { appZoom } from '@/shared/lib/app-zoom'
import {
  CHAERIN_V2_LANDMARKS,
  computePointerGaze,
  computePreviewView,
  modelPointToScreen,
  type AlivingView,
} from './aliving-view'
import { toV2ExpressionName } from './expression-map'
import type { PreviewMateSource } from './mate-source'
import { registerPreviewRenderer } from './preview-registry'
import { mateWarmPool } from './warm-pool'
import { warmKey } from './warm-renderer'
import type { MateRenderStatus, MateRenderer } from './types'

export type AlivingPreviewStatus = MateRenderStatus | 'none'

function sourceKey(source: PreviewMateSource, scope: string, attempt: number): string {
  if (source.kind !== 'aliving') return ''
  return JSON.stringify([scope, source.modelUrl, source.engineUrl, source.playerUrl, source.reactionsUrl ?? '', attempt])
}

/**
 * Owns one v2 (Aliving2D) renderer for a mate preview stage.
 * - Camera: reproduces the hero still's framing at the host's size (`computePreviewView`), kept in sync on resize.
 * - Gaze: follows the mouse/pen across the window while `tracking` is on, otherwise looks at the viewer.
 * - Expressions: accepts legacy Cubism file names, v2 names or Korean labels (`toV2ExpressionName`).
 * - Pause: `paused` from the caller, and automatically while the stage is off screen (IntersectionObserver).
 * - Cleanup: the renderer (WebGL context, RAF, listeners) is destroyed when the source changes or the page leaves.
 */
export function useAlivingPreview({
  source,
  hostRef,
  scope,
  paused,
  tracking,
  framing,
  pixelScale,
  outfit,
}: {
  source: PreviewMateSource
  hostRef: RefObject<HTMLDivElement | null>
  scope: string
  paused: boolean
  tracking: boolean
  /** Camera for a stage size (layout px). Default: the hero still's framing (`computePreviewView`). */
  framing?: (width: number, height: number) => AlivingView
  /** Supersampling factor for small stages (see AlivingRenderer). */
  pixelScale?: number
  /**
   * What the model wears (a server outfit code, AlivingRenderer `setOutfit`; null or undefined: the default). Only the
   * connection record passes one (the call's outfit). A warm renderer that wore another outfit on an earlier screen
   * changes at once, so a preview never shows the last screen's outfit.
   */
  outfit?: string | null
}) {
  const framingRef = useRef(framing ?? computePreviewView)
  const outfitRef = useRef(outfit)
  useEffect(() => {
    outfitRef.current = outfit
  }, [outfit])
  useEffect(() => {
    framingRef.current = framing ?? computePreviewView
  }, [framing])
  const [attempt, setAttempt] = useState(0)
  const key = sourceKey(source, scope, attempt)
  const [result, setResult] = useState<{ key: string; status: MateRenderStatus } | null>(null)
  const rendererRef = useRef<MateRenderer | null>(null)
  const viewRef = useRef<AlivingView | null>(null)
  const status: AlivingPreviewStatus = !key ? 'none' : result?.key === key ? result.status : 'loading'
  const retry = useCallback(() => setAttempt((value) => value + 1), [])

  useEffect(() => {
    const host = hostRef.current
    if (!key || source.kind !== 'aliving' || !host) return
    // Layout size (a transformed host has a skewed bounding box).
    const initialView = framingRef.current(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight))
    viewRef.current = initialView
    // A renderer warmed on an earlier screen (home's idle prewarm, or the previous preview of the same model) is
    // taken as is: engine, model and textures are already loaded.
    const poolKey = warmKey(source, pixelScale ?? 1)
    const owner = mateWarmPool.generation()
    const warm = mateWarmPool.claim(poolKey)
    const renderer = warm ?? new AlivingRenderer({
      modelUrl: source.modelUrl,
      engineUrl: source.engineUrl,
      playerUrl: source.playerUrl,
      reactionsUrl: source.reactionsUrl,
      initialView,
      pixelScale,
      maxPixelRatio: pixelScale && pixelScale > 1 ? 3 : 2,
    })
    if (warm) renderer.setView(initialView.zoom, initialView.cx, initialView.cy)
    const wear = outfitRef.current ?? null
    if (wear !== null || (renderer.outfitCode() ?? null) !== null) renderer.setOutfit(wear, warm ? 0 : undefined)
    rendererRef.current = renderer
    const unmarkActive = mateWarmPool.markActive(poolKey)
    const unregister = registerPreviewRenderer(renderer)
    const sync = () => setResult({ key, status: renderer.getStatus() })
    const unsubscribe = renderer.subscribe(sync)
    renderer.attach(host)
    // A warm renderer may already be ready (no status change will follow).
    if (warm && renderer.getStatus() !== 'loading') queueMicrotask(sync)

    const resizeObserver = new ResizeObserver(() => {
      const nextWidth = host.clientWidth
      const nextHeight = host.clientHeight
      if (nextWidth <= 0 || nextHeight <= 0) return
      const view = framingRef.current(nextWidth, nextHeight)
      viewRef.current = view
      renderer.setView(view.zoom, view.cx, view.cy)
    })
    resizeObserver.observe(host)

    return () => {
      resizeObserver.disconnect()
      unsubscribe()
      unregister()
      unmarkActive()
      // Kept warm for the next preview of this model (another screen, or StrictMode's remount); destroyed when
      // nothing claims it in time (warm-renderer.ts).
      mateWarmPool.park(poolKey, renderer, owner)
      if (rendererRef.current === renderer) rendererRef.current = null
      viewRef.current = null
    }
    // `source` fields are all part of `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, hostRef, pixelScale])

  // A new outfit for the same model (the record learning it late): cross-faded like the call's.
  useEffect(() => {
    const renderer = rendererRef.current
    if (renderer instanceof AlivingRenderer && (renderer.outfitCode() ?? null) !== (outfit ?? null)) renderer.setOutfit(outfit ?? null)
  }, [outfit])

  // Off screen (scrolled away, inside a hidden view such as a list view, display: none) the model stops drawing.
  const [onScreen, setOnScreen] = useState(true)
  useEffect(() => {
    const host = hostRef.current
    if (!key || !host || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1]
      if (entry) setOnScreen(entry.isIntersecting)
    })
    observer.observe(host)
    return () => observer.disconnect()
  }, [key, hostRef])

  useEffect(() => {
    rendererRef.current?.setPaused(paused || !onScreen)
  }, [paused, onScreen, status])

  // Window-wide cursor gaze (mouse/pen only), RAF-throttled; returns to the viewer when it stops.
  useEffect(() => {
    const renderer = rendererRef.current
    if (!renderer || status !== 'ready') return
    if (!tracking) {
      renderer.lookAt(0, 0)
      return
    }
    let frame: number | null = null
    let pending: { x: number; y: number } | null = null
    const flush = () => {
      frame = null
      const point = pending
      pending = null
      const host = hostRef.current
      const view = viewRef.current
      if (!point || !host || !view || document.hidden) return
      const rect = host.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      const face = modelPointToScreen(
        CHAERIN_V2_LANDMARKS.centerX,
        CHAERIN_V2_LANDMARKS.eyesY,
        host.clientWidth || rect.width,
        host.clientHeight || rect.height,
        view,
      )
      // The face is in the host's CSS px; the rect and the pointer are on screen (× the wide-window zoom, app-zoom.ts).
      const zoom = appZoom(host.ownerDocument)
      const gaze = computePointerGaze({
        pointerX: point.x,
        pointerY: point.y,
        faceX: rect.left + face.x * zoom,
        faceY: rect.top + face.y * zoom,
        stageWidth: rect.width,
        stageHeight: rect.height,
      })
      renderer.lookAt(gaze.x, gaze.y)
    }
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return
      pending = { x: event.clientX, y: event.clientY }
      if (frame === null) frame = requestAnimationFrame(flush)
    }
    const reset = () => {
      if (frame !== null) cancelAnimationFrame(frame)
      frame = null
      pending = null
      renderer.lookAt(0, 0)
    }
    const onPointerOut = (event: PointerEvent) => {
      if (!event.relatedTarget) reset()
    }
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    document.addEventListener('pointerout', onPointerOut)
    window.addEventListener('blur', reset)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      document.removeEventListener('pointerout', onPointerOut)
      window.removeEventListener('blur', reset)
      if (frame !== null) cancelAnimationFrame(frame)
      renderer.lookAt(0, 0)
    }
  }, [status, tracking, hostRef])

  const setExpression = useCallback((value: string | null) => {
    const name = toV2ExpressionName(value)
    // Unknown references keep the current face rather than snapping back to neutral.
    if (name === undefined) return
    rendererRef.current?.setExpression(name)
  }, [])

  const setTalking = useCallback((active: boolean) => {
    rendererRef.current?.setTalking?.(active)
  }, [])

  return { status, retry, setExpression, setTalking }
}
