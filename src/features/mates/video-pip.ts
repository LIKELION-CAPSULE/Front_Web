/**
 * Safari 미니 모드 스파이크 (docs/SAFARI_MINI_MODE_SPIKE.md): a "watch only" mini mode for browsers without Document
 * Picture-in-Picture. The call is drawn into a canvas, the canvas streams into a muted <video>, and the video goes into
 * the browser's ordinary video PiP window. Nothing in it can be typed or tapped; the window's own media buttons are
 * mapped through the Media Session API.
 *
 * Off for real users: only behind `?safariPip=1` (or `force`), and only in dev / mock builds (use-video-pip.ts).
 */

export type VideoPipMode = 'off' | 'fallback' | 'force'
export type VideoPipCapture = 'manual' | 'auto'
export type VideoPipOptions = {
  /** `fallback`: only where Document PiP is missing (Safari). `force`: always (to try it in Chrome). */
  mode: VideoPipMode
  /** Frames per second while the PiP window is open. */
  fps: number
  /** `manual`: captureStream(0) + requestFrame() after each drawn frame. `auto`: captureStream(fps). */
  capture: VideoPipCapture
  /** Canvas pixels per CSS pixel of the 320×400 scene. */
  scale: number
  /** Diagnostics: draw her live model at full rate even while the window is closed (the preview moves; WebKit checks). */
  live: boolean
}

const STORAGE_KEY = 'capsule:spike-video-pip'
export const VIDEO_PIP_DEFAULTS: Omit<VideoPipOptions, 'mode'> = { fps: 24, capture: 'manual', scale: 2, live: false }
/** The scene's size in CSS pixels (portrait, like the Document PiP window's default 360×520 shape). */
export const VIDEO_PIP_SIZE = { width: 320, height: 400 } as const
/** While the PiP window is closed the stream is kept warm (a video must have frames before PiP can open) at this rate. */
export const VIDEO_PIP_IDLE_FPS = 2

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const clampNumber = (value: number, min: number, max: number, fallback: number) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback

/**
 * Reads the spike's switches from the address (`?safariPip=1|force|0`, `pipFps`, `pipCapture`, `pipScale`, `pipLive`) and keeps
 * them for this tab, so they survive the way into a call (the address loses its query on navigation). `allowed`: dev
 * or mock build — otherwise always off, whatever the address says.
 */
export function readVideoPipOptions(search: string, store: Store | null, allowed: boolean): VideoPipOptions {
  const off: VideoPipOptions = { mode: 'off', ...VIDEO_PIP_DEFAULTS }
  if (!allowed) return off
  const params = new URLSearchParams(search)
  const flag = params.get('safariPip')
  let saved: Partial<VideoPipOptions> | null
  try { saved = JSON.parse(store?.getItem(STORAGE_KEY) ?? 'null') as Partial<VideoPipOptions> | null } catch { saved = null }
  if (flag === '0' || flag === 'off') {
    try { store?.removeItem(STORAGE_KEY) } catch { /* Nothing kept. */ }
    return off
  }
  const mode: VideoPipMode = flag === 'force' ? 'force' : flag === '1' || flag === 'true' ? 'fallback' : saved?.mode === 'force' || saved?.mode === 'fallback' ? saved.mode : 'off'
  if (mode === 'off') return off
  const number = (key: string, fallback: number) => params.has(key) ? Number(params.get(key)) : fallback
  const captureParam = params.get('pipCapture')
  const options: VideoPipOptions = {
    mode,
    fps: Math.round(clampNumber(number('pipFps', saved?.fps ?? VIDEO_PIP_DEFAULTS.fps), 5, 30, VIDEO_PIP_DEFAULTS.fps)),
    capture: captureParam === 'auto' || captureParam === 'manual' ? captureParam : saved?.capture === 'auto' ? 'auto' : VIDEO_PIP_DEFAULTS.capture,
    scale: clampNumber(number('pipScale', saved?.scale ?? VIDEO_PIP_DEFAULTS.scale), 1, 2, VIDEO_PIP_DEFAULTS.scale),
    live: params.has('pipLive') ? params.get('pipLive') === '1' : saved?.live === true,
  }
  try { store?.setItem(STORAGE_KEY, JSON.stringify(options)) } catch { /* This page only then. */ }
  return options
}

/** The tab's own sessionStorage as it was at start-up (the local mock swaps in a scoped one later). */
let startStore: Store | null = null
/**
 * At start-up (main.tsx), before the router drops the query and before the local mock scopes sessionStorage: keeps
 * the spike's switches for this tab.
 */
export function rememberVideoPipOptions(search: string) {
  try { startStore = window.sessionStorage } catch { startStore = null }
  if (/[?&](safariPip|pip(Fps|Capture|Scale|Live))=/.test(search)) readVideoPipOptions(search, startStore, true)
}
/** Where the switches are kept (see `rememberVideoPipOptions`). */
export function videoPipStore(): Store | null {
  if (startStore) return startStore
  try { return window.sessionStorage } catch { return null }
}

/** Whether this browser can put a canvas stream into a video PiP window at all (Safari also via its webkit API). */
export function videoPipSupported(doc: Document | undefined = typeof document === 'undefined' ? undefined : document): boolean {
  if (!doc) return false
  const canvas = doc.createElement('canvas')
  const video = doc.createElement('video') as WebkitVideo
  if (typeof canvas.captureStream !== 'function') return false
  return (typeof video.requestPictureInPicture === 'function' && doc.pictureInPictureEnabled !== false) || typeof video.webkitSetPresentationMode === 'function'
}

/** Whether this call screen uses the video PiP: `force` always, `fallback` only without Document PiP. */
export function videoPipActive(mode: VideoPipMode, documentPip: boolean, supported: boolean) {
  return supported && (mode === 'force' || (mode === 'fallback' && !documentPip))
}

type WebkitVideo = HTMLVideoElement & {
  webkitSetPresentationMode?: (mode: 'inline' | 'picture-in-picture' | 'fullscreen') => void
  webkitPresentationMode?: string
  webkitSupportsPresentationMode?: (mode: string) => boolean
}

export type VideoPipStatus = 'idle' | 'opening' | 'open'
/** What the diagnostics panel shows (and what the spike asks the user's Safari to confirm). */
export type VideoPipStats = {
  status: VideoPipStatus
  /** Frames drawn in total / while the page was hidden (another tab or app in front). */
  frames: number
  hiddenFrames: number
  /** Frames the <video> presented (requestVideoFrameCallback) — in total / while hidden. */
  videoFrames: number
  hiddenVideoFrames: number
  /** Mean time to draw one frame (ms; WebKit's clock is 1 ms coarse, so this is a running mean). */
  drawMs: number
  /** Frames per second drawn over the last ~2 s. */
  fps: number
  /** The last hidden stretch: how long, how many frames drawn, how many the video presented. */
  lastHidden: { seconds: number; frames: number; videoFrames: number } | null
  /** Timer driving the frames: a Worker's interval (not throttled with the page) or the page's own. */
  clock: 'worker' | 'page'
  /** Media Session actions received and video events (newest last, short). */
  log: string[]
  error: string
}

export type VideoPipController = ReturnType<typeof createVideoPipController>

/**
 * The canvas → stream → <video> → PiP pipeline. `paint` draws one frame into the 2D context (scaled to CSS pixels);
 * `open` must run inside the click (user activation): it calls the PiP request before anything awaits.
 */
export function createVideoPipController(options: {
  fps: number
  /** Full rate also while closed (diagnostics: `pipLive`). */
  live?: boolean
  capture: VideoPipCapture
  scale: number
  paint: (ctx: CanvasRenderingContext2D, now: number, open: boolean, stats: VideoPipStats) => void
  /** Status changes (open / closed) — the caller turns the model's own frames off while open, on again after. */
  onStatus?: (status: VideoPipStatus) => void
  /** Media Session buttons of the PiP window (read when the window opens). */
  actions?: Partial<Record<'play' | 'pause' | 'nexttrack' | 'previoustrack' | 'seekforward' | 'seekbackward', () => void>>
  /** The window's ⏯ paused the video itself (no Media Session call): the same button, as a toggle. */
  onVideoPaused?: () => void
  metadata?: () => { title: string; artist?: string; artwork?: string }
}) {
  const { width, height } = VIDEO_PIP_SIZE
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * options.scale)
  canvas.height = Math.round(height * options.scale)
  const ctx = canvas.getContext('2d', { alpha: false })
  const video = document.createElement('video') as WebkitVideo
  video.muted = true
  video.playsInline = true
  video.autoplay = true
  video.setAttribute('playsinline', '')
  video.setAttribute('aria-hidden', 'true')
  video.disablePictureInPicture = false
  const manual = options.capture === 'manual' && typeof CanvasCaptureMediaStreamTrack !== 'undefined' && 'requestFrame' in CanvasCaptureMediaStreamTrack.prototype
  const stream = canvas.captureStream(manual ? 0 : options.fps)
  const track = stream.getVideoTracks()[0] as (MediaStreamTrack & { requestFrame?: () => void }) | undefined
  video.srcObject = stream

  const listeners = new Set<() => void>()
  let stats: VideoPipStats = {
    status: 'idle', frames: 0, hiddenFrames: 0, videoFrames: 0, hiddenVideoFrames: 0, drawMs: 0, fps: 0,
    lastHidden: null, clock: 'page', log: [], error: '',
  }
  let destroyed = false
  const set = (patch: Partial<VideoPipStats>) => { stats = { ...stats, ...patch }; listeners.forEach(listener => listener()) }
  const note = (line: string) => {
    const time = new Date().toLocaleTimeString('ko-KR', { hour12: false })
    set({ log: [...stats.log, `${time} ${line}`].slice(-8) })
  }

  // The frame clock. A Worker's timer keeps its pace while the page is hidden (a page's timers are throttled and its
  // animation frames stop); its messages still reach the page. Falls back to the page's own interval.
  let worker: Worker | null = null
  let pageTimer = 0
  const recent: number[] = []
  let drawTotal = 0
  let drawCount = 0
  let hiddenSince: { at: number; frames: number; videoFrames: number } | null = null
  const tick = () => {
    if (destroyed || !ctx) return
    const now = performance.now()
    try { options.paint(ctx, now, stats.status === 'open', stats) } catch (error) { set({ error: String(error) }); return }
    if (manual) track?.requestFrame?.()
    const spent = performance.now() - now
    drawTotal += spent; drawCount++
    recent.push(now)
    while (recent.length && (recent[0] ?? now) < now - 2000) recent.shift()
    const hidden = document.hidden
    // Batched into the store every ~0.5 s (a re-render per frame would cost more than the frame).
    stats.frames++
    if (hidden) stats.hiddenFrames++
    if (drawCount >= 12) {
      set({ drawMs: +(drawTotal / Math.max(1, drawCount)).toFixed(2), fps: +(recent.length / 2).toFixed(1) })
      drawTotal = 0; drawCount = 0
    }
  }
  const setRate = (fps: number) => {
    const interval = Math.round(1000 / fps)
    if (worker) { worker.postMessage(interval); return }
    window.clearInterval(pageTimer)
    pageTimer = window.setInterval(tick, interval)
  }
  try {
    const source = 'let t=0;onmessage=e=>{clearInterval(t);if(e.data>0)t=setInterval(()=>postMessage(0),e.data)}'
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
    worker = new Worker(url)
    URL.revokeObjectURL(url)
    worker.onmessage = tick
    stats.clock = 'worker'
  } catch {
    worker = null
  }

  // Frames the video really presented (a second, independent count: drawn ≠ shown if the capture stalls).
  const countVideoFrame = () => {
    if (destroyed) return
    stats.videoFrames++
    if (document.hidden) stats.hiddenVideoFrames++
    video.requestVideoFrameCallback?.(countVideoFrame)
  }
  video.requestVideoFrameCallback?.(countVideoFrame)

  const onVisibility = () => {
    if (document.hidden) hiddenSince = { at: performance.now(), frames: stats.frames, videoFrames: stats.videoFrames }
    else if (hiddenSince) {
      const lastHidden = {
        seconds: +((performance.now() - hiddenSince.at) / 1000).toFixed(1),
        frames: stats.frames - hiddenSince.frames,
        videoFrames: stats.videoFrames - hiddenSince.videoFrames,
      }
      hiddenSince = null
      set({ lastHidden })
      note(`숨김 ${lastHidden.seconds}s: 그림 ${lastHidden.frames} · 영상 ${lastHidden.videoFrames}`)
    }
  }
  document.addEventListener('visibilitychange', onVisibility)

  const setStatus = (status: VideoPipStatus) => {
    if (stats.status === status) return
    set({ status })
    setRate(status === 'open' || options.live ? options.fps : VIDEO_PIP_IDLE_FPS)
    if (status === 'open') claimMediaSession()
    else if (status === 'idle') releaseMediaSession()
    options.onStatus?.(status)
  }
  const entered = () => { note('PiP 열림'); setStatus('open') }
  const left = () => { note('PiP 닫힘'); setStatus('idle') }
  const presentation = () => {
    const mode = video.webkitPresentationMode
    note(`presentation: ${mode}`)
    if (mode === 'picture-in-picture') setStatus('open')
    else if (mode === 'inline' && stats.status !== 'idle') setStatus('idle')
  }
  const inPip = () => document.pictureInPictureElement === video || video.webkitPresentationMode === 'picture-in-picture'
  // The PiP window's ⏯ may pause the video directly instead of calling the Media Session handler: count that as the
  // same button (the caller's `pause`) and keep the picture moving. Closing the window can pause it too, just before
  // it leaves PiP, so this waits a moment and only counts a pause while the video is still in the window.
  const paused = () => {
    if (destroyed || stats.status !== 'open') return
    window.setTimeout(() => {
      if (destroyed || stats.status !== 'open' || !inPip() || !video.paused) return
      note('video pause 이벤트')
      options.onVideoPaused?.()
      void video.play().catch(() => {})
    }, 200)
  }
  video.addEventListener('enterpictureinpicture', entered)
  video.addEventListener('leavepictureinpicture', left)
  video.addEventListener('webkitpresentationmodechanged', presentation)
  video.addEventListener('pause', paused)

  const session = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined
  function claimMediaSession() {
    if (!session) return
    try {
      const metadata = options.metadata?.()
      session.metadata = metadata
        ? new MediaMetadata({ title: metadata.title, artist: metadata.artist ?? '', artwork: metadata.artwork ? [{ src: metadata.artwork }] : [] })
        : null
    } catch { /* Metadata is decoration. */ }
    for (const [action, handler] of Object.entries(options.actions ?? {}) as [MediaSessionAction, () => void][]) {
      try {
        session.setActionHandler(action, () => { note(`mediaSession: ${action}`); handler() })
      } catch { note(`mediaSession ${action} 미지원`) }
    }
  }
  function releaseMediaSession() {
    if (!session) return
    for (const action of Object.keys(options.actions ?? {}) as MediaSessionAction[]) {
      try { session.setActionHandler(action, null) } catch { /* Not supported: nothing set. */ }
    }
    try { session.metadata = null } catch { /* Nothing to clear. */ }
  }

  function close() {
    if (stats.status === 'idle') return
    if (document.pictureInPictureElement === video) void document.exitPictureInPicture().catch(() => {})
    else if (video.webkitPresentationMode === 'picture-in-picture') video.webkitSetPresentationMode?.('inline')
    setStatus('idle')
  }

  setRate(options.live ? options.fps : VIDEO_PIP_IDLE_FPS)
  tick()
  // Not awaited anywhere: a stream video's play() may never settle (seen in WebKit and Chrome, spike bench).
  void video.play().catch(() => {})

  return {
    video,
    canvas,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
    getStats: () => stats,
    /** Inside the click: no await before the request (user activation). */
    open(): boolean {
      if (destroyed) return false
      if (stats.status === 'open') return true
      // Draw at full rate already (the window's first frames), and make sure the video plays.
      setRate(options.fps)
      tick()
      void video.play().catch(() => {})
      set({ status: 'opening', error: '' })
      if (typeof video.requestPictureInPicture === 'function' && document.pictureInPictureEnabled !== false) {
        video.requestPictureInPicture().then(
          () => { if (stats.status !== 'open') setStatus('open') },
          (error: unknown) => {
            const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
            note(`열기 실패: ${message}`)
            set({ error: message })
            setStatus('idle')
            setRate(options.live ? options.fps : VIDEO_PIP_IDLE_FPS)
          },
        )
        return true
      }
      if (typeof video.webkitSetPresentationMode === 'function') {
        try { video.webkitSetPresentationMode('picture-in-picture'); return true } catch (error) { set({ error: String(error) }) }
      }
      setStatus('idle')
      return false
    },
    close,
    /** Media Session's ⏯ icon: `playing` while her voice is on. */
    setPlaybackState(state: 'playing' | 'paused') {
      if (session && stats.status === 'open') try { session.playbackState = state } catch { /* Decoration. */ }
    },
    destroy() {
      if (destroyed) return
      close()
      destroyed = true
      worker?.terminate()
      window.clearInterval(pageTimer)
      document.removeEventListener('visibilitychange', onVisibility)
      video.removeEventListener('enterpictureinpicture', entered)
      video.removeEventListener('leavepictureinpicture', left)
      video.removeEventListener('webkitpresentationmodechanged', presentation)
      video.removeEventListener('pause', paused)
      releaseMediaSession()
      track?.stop()
      video.srcObject = null
      video.remove()
      listeners.clear()
    },
  }
}
