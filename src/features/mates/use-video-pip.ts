import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { SessionModelStage } from '@/features/live2d/session-model'
import { setVideoPipShowing } from './document-pip'
import {
  createVideoPipController, readVideoPipDevFlags, VIDEO_PIP_SCALE, VIDEO_PIP_SIZE, videoPipActions, videoPipChosen,
  videoPipDevStore, videoPipEnvironment, VIDEO_PIP_TEXT, type VideoPipController, type VideoPipHandlers, type VideoPipStats,
} from './video-pip'
import { paintVideoPipScene, type VideoPipScene } from './video-pip-scene'

/** What the call screen feeds the mini mode each render (read by the frame loop through a ref, no re-render per frame). */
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
  handlers: VideoPipHandlers
  /** ⏯'s icon: `playing` (⏸ shown) — not listening when ⏯ is 말하기, her voice on when it is 음성. */
  playing: boolean
}
type Pictures = { room: HTMLImageElement | null; still: HTMLImageElement | null }

const IDLE_STATS: VideoPipStats = { status: 'idle', frames: 0, hiddenFrames: 0, videoFrames: 0, drawMs: 0, lastHidden: null, perf: null, log: [], error: '' }
const noStats = () => () => {}
/** ⟳10 has really reached the page in this tab (then the picture's bottom line adds ⏩ 쓰다듬기). */
let tapWorked = false
const idleStats = () => IDLE_STATS
/** A warmed-up stream nobody opened is released this long after the pointer and focus left the dock. */
const COOL_MS = 15_000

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
 * 미니 모드(보기 전용) for Safari (video-pip.ts). `documentPip`: this browser has Document PiP (then nothing here is
 * used, unless `?safariPip=force` in development). `enabled`: the call is on (off: everything is released).
 *
 * The stream is made only when it may be needed — the pointer or focus comes near the dock (`warm`) — and released
 * whole when the window closes, the call ends, or 15 s after a warm-up nobody used (`cool`).
 */
export function useVideoPip({ documentPip, stage, enabled }: { documentPip: boolean; stage: SessionModelStage | null; enabled: boolean }) {
  const [flags] = useState(() => readVideoPipDevFlags(
    typeof location === 'undefined' ? '' : location.search,
    typeof window === 'undefined' ? null : videoPipDevStore(),
    import.meta.env.DEV,
  ))
  const [env] = useState(() => videoPipEnvironment())
  const available = videoPipChosen({ ...env, documentPip }, flags.force)
  const feedRef = useRef<VideoPipFeed | null>(null)
  const picturesRef = useRef<Pictures>({ room: null, still: null })
  const stageRef = useRef(stage)
  useLayoutEffect(() => { stageRef.current = stage }, [stage])
  const [host, setHost] = useState<HTMLElement | null>(null)
  const [controller, setController] = useState<VideoPipController | null>(null)
  const controllerRef = useRef<VideoPipController | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const [error, setError] = useState('')
  const coolTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const release = useCallback(() => {
    clearTimeout(coolTimer.current)
    const current = controllerRef.current
    controllerRef.current = null
    if (current) {
      current.destroy()
      stageRef.current?.setExternalFrames?.(false)
      setVideoPipShowing(false)
    }
    setController(null)
  }, [])

  const make = useCallback((): VideoPipController | null => {
    if (controllerRef.current && !controllerRef.current.destroyed) return controllerRef.current
    if (!available || !enabled || !host) return null
    const font = getComputedStyle(host).fontFamily || undefined
    let wasOpen = false
    const made = createVideoPipController({
      host,
      live: flags.debug,
      debug: flags.debug,
      buttons: flags.debug ? flags.buttons : null,
      paint(ctx, now, open, stats) {
        const current = feedRef.current
        if (!current) return
        // Open: her live model, one frame drawn now and copied in this same task. Warming up: her still.
        const canvas = open || flags.debug ? stageRef.current?.stepFrame?.(now) ?? null : null
        const still = picturesRef.current.still
        const mate = canvas && canvas.width && canvas.height
          ? { image: canvas, width: canvas.width, height: canvas.height }
          : still?.naturalWidth ? { image: still, width: still.naturalWidth, height: still.naturalHeight } : null
        paintVideoPipScene(ctx, { ...VIDEO_PIP_SIZE, scale: VIDEO_PIP_SCALE }, {
          ...current.scene,
          time: current.time?.(Date.now()) ?? current.scene.time,
          hints: current.scene.hints && { ...current.scene.hints, forward: tapWorked && current.handlers.tap ? '쓰다듬기' : undefined },
          debug: flags.debug ? `${canvas ? 'live' : 'still'} · #${stats.frames}${document.hidden ? ' · hidden' : ''}` : undefined,
        }, { room: picturesRef.current.room, mate, font }, now)
      },
      onStatus(status, failure) {
        if (status === 'open') {
          wasOpen = true
          stageRef.current?.setExternalFrames?.(true)
          setVideoPipShowing(true)
          setError('')
          setAnnouncement(VIDEO_PIP_TEXT.opened)
          return
        }
        if (status !== 'idle') return
        stageRef.current?.setExternalFrames?.(flags.debug)
        setVideoPipShowing(false)
        if (failure) setError(VIDEO_PIP_TEXT.failed)
        if (wasOpen) {
          setAnnouncement(VIDEO_PIP_TEXT.closed)
          // Closed: release everything (after this event has finished running).
          setTimeout(() => { if (controllerRef.current === made) release() }, 0)
        }
      },
      actions: () => {
        const handlers = feedRef.current?.handlers ?? { setVoice: () => {} }
        const tap = handlers.tap
        return videoPipActions({ ...handlers, tap: tap && (() => { tapWorked = true; tap() }) })
      },
      metadata: () => ({ title: feedRef.current?.title ?? 'CAPSULE', artist: feedRef.current?.artist, artwork: feedRef.current?.still }),
    })
    if (flags.debug) stageRef.current?.setExternalFrames?.(true)
    controllerRef.current = made
    setController(made)
    return made
  }, [available, enabled, host, flags.debug, flags.buttons, release])

  /** The pointer or focus is near the dock: make the stream ready (a video needs frames before PiP can open). */
  const warm = useCallback(() => {
    clearTimeout(coolTimer.current)
    if (!controllerRef.current) make()
  }, [make])
  /** The pointer and focus left the dock: a warm-up nobody opened goes after a while. */
  const cool = useCallback(() => {
    clearTimeout(coolTimer.current)
    coolTimer.current = setTimeout(() => {
      if (controllerRef.current?.getStats().status === 'idle') release()
    }, COOL_MS)
  }, [release])

  /** Inside the click. Not warmed up yet (no frame): opens as soon as the first frame is there. */
  const open = useCallback(() => {
    setError('')
    const made = make()
    if (!made) return false
    if (made.ready) return made.open()
    made.video.addEventListener('loadeddata', () => { if (!made.destroyed) made.open() }, { once: true })
    return true
  }, [make])
  const close = useCallback(() => { controllerRef.current?.close() }, [])

  // The call ended (or the screen left): everything goes.
  useEffect(() => {
    if (enabled && available && host) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- releasing the stream (DOM made outside React) is the point.
    release()
  }, [enabled, available, host, release])
  useEffect(() => release, [release])

  // A stage that arrives (or changes) while the window is open takes the external frames too.
  useEffect(() => {
    if (!controller || !stage) return
    const sync = () => stage.setExternalFrames?.(flags.debug || controller.getStats().status === 'open')
    sync()
    const unsubscribe = controller.subscribe(sync)
    return () => { unsubscribe(); stage.setExternalFrames?.(false) }
  }, [controller, stage, flags.debug])

  useEffect(() => {
    if (!announcement) return
    const timer = setTimeout(() => setAnnouncement(''), 4000)
    return () => clearTimeout(timer)
  }, [announcement])

  const stats = useSyncExternalStore(controller?.subscribe ?? noStats, controller?.getStats ?? idleStats)
  return {
    available,
    debug: flags.debug,
    status: stats.status,
    stats,
    stream: controller?.stream ?? null,
    controller,
    /** For a screen reader, and the note shown for a few seconds. */
    announcement,
    error,
    open,
    close,
    warm,
    cool,
    /** Where the <video> lives while inline: behind the call stage's picture (it must be in the page to play). */
    attachHost: setHost,
    setFeed: (next: VideoPipFeed, pictures: Pictures) => {
      feedRef.current = next
      picturesRef.current = pictures
    },
  }
}

/** Feeds the latest call state to the mini mode (after the render that made it). */
export function useVideoPipFeed(videoPip: Pick<ReturnType<typeof useVideoPip>, 'setFeed' | 'controller' | 'status'>, next: VideoPipFeed) {
  const room = useImage(videoPip.controller ? next.background : undefined)
  const still = useImage(videoPip.controller ? next.still : undefined)
  const { setFeed, controller } = videoPip
  useLayoutEffect(() => { setFeed(next, { room, still }) })
  const open = videoPip.status === 'open'
  const { playing } = next
  useEffect(() => {
    if (!open || !controller) return
    controller.setPlaybackState(playing ? 'playing' : 'paused')
  }, [controller, open, playing])
}
