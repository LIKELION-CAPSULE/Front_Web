import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { SessionModelStage } from '@/features/live2d/session-model'
import { setVideoPipShowing } from './document-pip'
import {
  createVideoPipController, readVideoPipOptions, VIDEO_PIP_SIZE, videoPipActive, videoPipStore, videoPipSupported,
  type VideoPipController, type VideoPipStats,
} from './video-pip'
import { paintVideoPipScene, type VideoPipScene } from './video-pip-scene'

/** What the call screen feeds the video PiP each render (read by the frame loop through a ref, no re-render per frame). */
export type VideoPipFeed = {
  scene: VideoPipScene
  /** The call time at `now` (ms), read every frame (a hidden tab re-renders rarely, so `scene.time` would stand still). */
  time?: (now: number) => string
  /** The call's background picture and her still (shown while the live model is not drawn). */
  background?: string
  still: string
  /** Media Session's title line (her name) and second line. */
  title: string
  artist: string
  voiceOn: boolean
  onToggleVoice: () => void
  onTapMate?: () => void
}

const IDLE_STATS: VideoPipStats = {
  status: 'idle', frames: 0, hiddenFrames: 0, videoFrames: 0, hiddenVideoFrames: 0, drawMs: 0, fps: 0,
  lastHidden: null, clock: 'page', log: [], error: '',
}
const noStats = () => () => {}

function useImage(url: string | undefined) {
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  useEffect(() => {
    if (!url) return
    let alive = true
    const next = new Image()
    // A cross-origin picture without CORS would taint the canvas and stop the stream: then it is left out.
    next.crossOrigin = 'anonymous'
    next.decoding = 'async'
    next.onload = () => { if (alive) setImage(next) }
    next.onerror = () => { if (alive) setImage(null) }
    next.src = url
    return () => { alive = false }
  }, [url])
  return url ? image : null
}

/**
 * Safari 미니 모드 스파이크 (docs/SAFARI_MINI_MODE_SPIKE.md): the call screen's video PiP, behind `?safariPip=1`
 * (`force`: also where Document PiP exists) in dev / mock builds only. `active` false: nothing is made.
 * The scene and the buttons come later in the render (`useVideoPipFeed`), so this can sit next to `useDocumentPip`.
 */
export function useVideoPip(documentPip: boolean, stage: SessionModelStage | null) {
  const [options] = useState(() => readVideoPipOptions(
    typeof location === 'undefined' ? '' : location.search,
    typeof window === 'undefined' ? null : videoPipStore(),
    import.meta.env.DEV || import.meta.env.VITE_DATA_SOURCE === 'mock',
  ))
  const [supported] = useState(() => videoPipSupported())
  const active = videoPipActive(options.mode, documentPip, supported)
  const feedRef = useRef<VideoPipFeed | null>(null)
  const imagesRef = useRef<{ room: HTMLImageElement | null; still: HTMLImageElement | null }>({ room: null, still: null })
  const stageRef = useRef(stage)
  useLayoutEffect(() => { stageRef.current = stage }, [stage])
  const [controller, setController] = useState<VideoPipController | null>(null)

  useEffect(() => {
    if (!active) return
    const font = getComputedStyle(document.body).fontFamily || undefined
    const made = createVideoPipController({
      fps: options.fps,
      live: options.live,
      capture: options.capture,
      scale: options.scale,
      paint(ctx, now, open, stats) {
        const current = feedRef.current
        if (!current) return
        // Open: her live model, one frame drawn now and copied in this same task. Closed (kept warm): her still.
        const canvas = open || options.live ? stageRef.current?.stepFrame?.(now) ?? null : null
        const still = imagesRef.current.still
        const mate = canvas && canvas.width && canvas.height
          ? { image: canvas, width: canvas.width, height: canvas.height }
          : still?.naturalWidth ? { image: still, width: still.naturalWidth, height: still.naturalHeight } : null
        paintVideoPipScene(ctx, { ...VIDEO_PIP_SIZE, scale: options.scale }, {
          ...current.scene,
          time: current.time?.(Date.now()) ?? current.scene.time,
          debug: `${stats.clock} · ${mate?.image === canvas && canvas ? 'live' : 'still'} · #${stats.frames} · ${stats.fps}fps${document.hidden ? ' · hidden' : ''}`,
        }, { room: imagesRef.current.room, mate, font }, now)
      },
      onStatus(status) {
        const open = status === 'open'
        stageRef.current?.setExternalFrames?.(open || options.live)
        setVideoPipShowing(open)
      },
      actions: {
        // ⏯ = 메이트 음성 on / off (the window has no other button that fits; docs/SAFARI_MINI_MODE_SPIKE.md).
        play: () => { if (feedRef.current && !feedRef.current.voiceOn) feedRef.current.onToggleVoice() },
        pause: () => { if (feedRef.current?.voiceOn) feedRef.current.onToggleVoice() },
        // ⏭ = 쓰다듬기 (the same short reaction as a tap on her).
        nexttrack: () => feedRef.current?.onTapMate?.(),
      },
      onVideoPaused: () => feedRef.current?.onToggleVoice(),
      metadata: () => ({ title: feedRef.current?.title ?? 'CAPSULE', artist: feedRef.current?.artist, artwork: feedRef.current?.still }),
    })
    setController(made)
    return () => {
      made.destroy()
      stageRef.current?.setExternalFrames?.(false)
      setVideoPipShowing(false)
      setController(null)
    }
  }, [active, options])

  // A stage that arrives (or changes) while the window is open takes the external frames too.
  useEffect(() => {
    if (!controller || !stage) return
    const sync = () => stage.setExternalFrames?.(options.live || controller.getStats().status === 'open')
    sync()
    const unsubscribe = controller.subscribe(sync)
    return () => { unsubscribe(); stage.setExternalFrames?.(false) }
  }, [controller, stage, options.live])

  const stats = useSyncExternalStore(controller?.subscribe ?? noStats, controller?.getStats ?? (() => IDLE_STATS))
  /** The live preview: the <video> itself, in the diagnostics panel (Safari may not play a video that is never shown). */
  const attachPreview = (host: HTMLElement | null) => {
    if (host && controller && controller.video.parentElement !== host) host.append(controller.video)
  }
  return {
    options,
    active,
    supported,
    status: stats.status,
    stats,
    open: () => controller?.open() ?? false,
    close: () => controller?.close(),
    controller,
    /** The latest call state and pictures (from an effect: `useVideoPipFeed`). */
    setFeed: (next: VideoPipFeed, pictures: { room: HTMLImageElement | null; still: HTMLImageElement | null }) => {
      feedRef.current = next
      imagesRef.current = pictures
    },
    attachPreview,
  }
}

/** Feeds the latest call state to the video PiP (after the render that made it). */
export function useVideoPipFeed(videoPip: ReturnType<typeof useVideoPip>, next: VideoPipFeed) {
  const room = useImage(videoPip.active ? next.background : undefined)
  const still = useImage(videoPip.active ? next.still : undefined)
  const { setFeed, controller } = videoPip
  useLayoutEffect(() => { setFeed(next, { room, still }) })
  const voiceOn = next.voiceOn
  const open = videoPip.status === 'open'
  useEffect(() => { if (open) controller?.setPlaybackState(voiceOn ? 'playing' : 'paused') }, [controller, open, voiceOn])
}
