/**
 * 미니 모드(보기 전용) — Safari (docs/SAFARI_MINI_MODE.md). Safari has no Document Picture-in-Picture, so the call is
 * drawn into a canvas, the canvas streams into a muted <video>, and the video goes into Safari's ordinary video PiP
 * window. Nothing in it can be typed or tapped; the window's own media buttons are mapped through the Media Session
 * API (`videoPipActions`), and the picture says what each button does.
 *
 * Only where Document PiP is missing and WebKit's video PiP is there (desktop Safari); Chrome · Edge · Firefox 151+
 * keep the Document PiP 미니 모드 untouched.
 */

import { startMseSource } from './video-pip-mse.ts'

/** Frames per second while the PiP window is open (spike: 15 fps costs a few % of one core; docs). */
export const VIDEO_PIP_FPS = 15
/** The scene's size in CSS pixels (portrait, like the Document PiP window's default shape) and its pixel density. */
export const VIDEO_PIP_SIZE = { width: 320, height: 400 } as const
export const VIDEO_PIP_SCALE = 2
/** While warming up (before the window opens) the stream draws at this rate: a video needs frames before PiP opens. */
export const VIDEO_PIP_WARM_FPS = 2

/** 미니 모드(보기 전용)'s words (dock, notes, settings, screen readers). */
export const VIDEO_PIP_TEXT = {
  label: '미니 모드(보기 전용)',
  open: '미니 모드(보기 전용)로 띄우기',
  close: '미니 모드(보기 전용) 닫기',
  /** The one-line hint (tooltip, the note when it opens, settings). */
  hint: '작은 창에서는 보기만 할 수 있어요. 창 버튼의 뜻은 창 아래에 적혀 있어요',
  opened: '미니 모드(보기 전용)를 열었어요',
  closed: '미니 모드(보기 전용)를 닫았어요',
  failed: '미니 모드를 열지 못했어요. 한 번 더 눌러 주세요',
} as const

/**
 * Diagnostics variants for the PiP window's ⟲10 / ⟳10 (real Safari, 2026-12-01: pressing them did nothing):
 * `a` as shipped (Media Session handlers + the video's `seeking`); `b` + a finite Media Session position
 * (`setPositionState`) and `seekto`; `c` + a jump in the video's `currentTime` read as the button; `d` the picture
 * played through Media Source Extensions (a finite, seekable video) instead of a live stream (video-pip-mse.ts).
 */
export type VideoPipVariant = 'a' | 'b' | 'c' | 'd'
export type VideoPipDevFlags = {
  /** Diagnostics panel and the frame line in the picture (`?safariPip=debug`). */
  debug: boolean
  /** Also where Document PiP exists, e.g. Chrome (`?safariPip=force`), to try it without Safari. */
  force: boolean
  /** `?safariPip=debug,b` … (default `a`). */
  variant: VideoPipVariant
}
const NO_FLAGS: VideoPipDevFlags = { debug: false, force: false, variant: 'a' }
const VARIANTS: readonly VideoPipVariant[] = ['a', 'b', 'c', 'd']
const STORAGE_KEY = 'capsule:video-pip-dev'
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/**
 * Development only: `?safariPip=debug`, `force` or `force,debug` (kept for the tab, since the router drops the query
 * on the way into a call), `?safariPip=0` forgets it. `dev` false (production): always none.
 */
export function readVideoPipDevFlags(search: string, store: Store | null, dev: boolean): VideoPipDevFlags {
  if (!dev) return NO_FLAGS
  const value = new URLSearchParams(search).get('safariPip')
  if (value === '0' || value === 'off') {
    try { store?.removeItem(STORAGE_KEY) } catch { /* Nothing kept. */ }
    return NO_FLAGS
  }
  if (value === null) {
    try {
      const saved = JSON.parse(store?.getItem(STORAGE_KEY) ?? 'null') as Partial<VideoPipDevFlags> | null
      return { debug: saved?.debug === true, force: saved?.force === true, variant: VARIANTS.find(item => item === saved?.variant) ?? 'a' }
    } catch { return NO_FLAGS }
  }
  const words = value.split(',')
  const flags = { debug: words.includes('debug'), force: words.includes('force'), variant: VARIANTS.find(item => words.includes(item)) ?? 'a' }
  try { store?.setItem(STORAGE_KEY, JSON.stringify(flags)) } catch { /* This page only then. */ }
  return flags
}

/** The tab's own sessionStorage as it was at start-up (the local mock swaps in a scoped one later). */
let startStore: Store | null = null
/** At start-up (main.tsx, development only), before the router drops the query and the local mock scopes storage. */
export function rememberVideoPipDevFlags(search: string) {
  try { startStore = window.sessionStorage } catch { startStore = null }
  if (/[?&]safariPip=/.test(search)) readVideoPipDevFlags(search, startStore, true)
}
export function videoPipDevStore(): Store | null {
  if (startStore) return startStore
  try { return window.sessionStorage } catch { return null }
}

type WebkitVideo = HTMLVideoElement & {
  webkitSetPresentationMode?: (mode: 'inline' | 'picture-in-picture' | 'fullscreen') => void
  webkitPresentationMode?: string
}

export type VideoPipEnvironment = {
  /** `documentPictureInPicture` exists (Chrome · Edge · Firefox 151+). */
  documentPip: boolean
  /** `HTMLCanvasElement.prototype.captureStream` */
  captureStream: boolean
  /** `HTMLVideoElement.prototype.requestPictureInPicture` and `document.pictureInPictureEnabled !== false` */
  videoPip: boolean
  /** WebKit's own `webkitSetPresentationMode` (Safari: macOS, iPadOS, iOS). */
  webkit: boolean
  /** A mouse or trackpad (`(hover: hover) and (pointer: fine)`): desktop Safari, not the phone's. */
  finePointer: boolean
}

/** What this browser has, read once. */
export function videoPipEnvironment(source: Window | undefined = typeof window === 'undefined' ? undefined : window): VideoPipEnvironment {
  const win = source as (Window & Partial<Pick<typeof globalThis, 'HTMLVideoElement' | 'HTMLCanvasElement'>>) | undefined
  if (!win) return { documentPip: false, captureStream: false, videoPip: false, webkit: false, finePointer: false }
  const video = win.HTMLVideoElement?.prototype as WebkitVideo | undefined
  return {
    documentPip: 'documentPictureInPicture' in win,
    captureStream: typeof win.HTMLCanvasElement?.prototype.captureStream === 'function',
    videoPip: typeof video?.requestPictureInPicture === 'function' && win.document.pictureInPictureEnabled !== false,
    webkit: typeof video?.webkitSetPresentationMode === 'function',
    finePointer: typeof win.matchMedia === 'function' && win.matchMedia('(hover: hover) and (pointer: fine)').matches,
  }
}

/**
 * Whether the call's 미니 모드 is the video PiP: no Document PiP, and desktop WebKit's video PiP (Safari). Chrome on
 * Android also has video PiP but no Document PiP; it is left out (untested), like Safari on phones. `force` (dev): any
 * browser with video PiP.
 */
export function videoPipChosen(env: VideoPipEnvironment, force = false) {
  if (!env.captureStream || !env.videoPip) return false
  if (force) return true
  return !env.documentPip && env.webkit && env.finePointer
}

/** The call's actions the PiP window's buttons can reach. */
export type VideoPipHandlers = {
  /** 메이트 음성 on / off. */
  setVoice: (on: boolean) => void
  /** 말하기: start listening, or stop (and send). Absent: no speech recognition here. */
  toggleTalk?: () => void
  /** 쓰다듬기 (the short reaction of a tap on her). */
  tap?: () => void
  toggleCamera?: () => void
  /** Ask to end the call (the tab's confirm; never ends it silently). */
  hangup?: () => void
}
export type VideoPipAction = 'play' | 'pause' | 'seekbackward' | 'seekforward' | 'togglemicrophone' | 'togglecamera' | 'hangup'

/**
 * The PiP window's buttons (real Safari, 2026-12-01: ⏯ and ⟲10 / ⟳10 show; ⏭ does not). Safari draws them as media
 * buttons, so the picture's bottom line says what they do here:
 * ⏯ = 메이트 음성 켜기·끄기, ⟲10 = 말하기 (start / stop and send), ⟳10 = 쓰다듬기.
 * The video-call buttons (`togglemicrophone` · `togglecamera` · `hangup`) are offered too, for a Safari that shows them.
 */
export function videoPipActions(handlers: VideoPipHandlers): Partial<Record<VideoPipAction, () => void>> {
  const actions: Partial<Record<VideoPipAction, () => void>> = {
    play: () => handlers.setVoice(true),
    pause: () => handlers.setVoice(false),
  }
  if (handlers.toggleTalk) { actions.seekbackward = handlers.toggleTalk; actions.togglemicrophone = handlers.toggleTalk }
  if (handlers.tap) actions.seekforward = handlers.tap
  if (handlers.toggleCamera) actions.togglecamera = handlers.toggleCamera
  if (handlers.hangup) actions.hangup = handlers.hangup
  return actions
}

export type VideoPipStatus = 'idle' | 'opening' | 'open'
/** Diagnostics (`?safariPip=debug`). */
export type VideoPipStats = {
  status: VideoPipStatus
  /** Frames drawn in total / while the page was hidden (another tab or app in front). */
  frames: number
  hiddenFrames: number
  /** Frames the <video> presented (requestVideoFrameCallback). */
  videoFrames: number
  /** Mean time to draw one frame (ms). */
  drawMs: number
  /** The last hidden stretch: how long, how many frames drawn. */
  lastHidden: { seconds: number; frames: number } | null
  /** Media Session actions and video events (newest last). */
  log: string[]
  error: string
}
const EMPTY_STATS: VideoPipStats = { status: 'idle', frames: 0, hiddenFrames: 0, videoFrames: 0, drawMs: 0, lastHidden: null, log: [], error: '' }

export type VideoPipController = ReturnType<typeof createVideoPipController>

/**
 * The canvas → stream → <video> → PiP pipeline, made when it may be needed (warm-up) and destroyed whole when the
 * window closes or the call ends (`destroy`: frame clock, stream track, video, Media Session handlers).
 * `paint` draws one frame (scaled to CSS pixels). `open` must run inside the click (user activation).
 */
export function createVideoPipController(options: {
  /** Where the <video> lives while inline (Safari may not play or present a video that is not in the page). */
  host: HTMLElement
  paint: (ctx: CanvasRenderingContext2D, now: number, open: boolean, stats: VideoPipStats) => void
  /** Status changes (open / closed / failed). */
  onStatus?: (status: VideoPipStatus, error?: string) => void
  /** The PiP window's buttons (read when it opens). */
  actions?: () => Partial<Record<VideoPipAction, () => void>>
  metadata?: () => { title: string; artist?: string; artwork?: string }
  /** Keep the warm-up rate at full rate (diagnostics). */
  live?: boolean
  /** Diagnostics (`?safariPip=debug`): log every video event and Media Session call, and try a variant. */
  debug?: { variant: VideoPipVariant } | null
}) {
  const debug = options.debug ?? null
  const variant = debug?.variant ?? 'a'
  const fps = VIDEO_PIP_FPS
  const doc = options.host.ownerDocument
  const canvas = doc.createElement('canvas')
  canvas.width = VIDEO_PIP_SIZE.width * VIDEO_PIP_SCALE
  canvas.height = VIDEO_PIP_SIZE.height * VIDEO_PIP_SCALE
  const ctx = canvas.getContext('2d', { alpha: false })
  const video = doc.createElement('video') as WebkitVideo
  video.muted = true
  video.playsInline = true
  video.setAttribute('playsinline', '')
  video.setAttribute('aria-hidden', 'true')
  video.tabIndex = -1
  video.className = 'video-pip-source'
  const manual = typeof CanvasCaptureMediaStreamTrack !== 'undefined' && 'requestFrame' in CanvasCaptureMediaStreamTrack.prototype
  const stream = canvas.captureStream(manual ? 0 : fps)
  const track = stream.getVideoTracks()[0] as (MediaStreamTrack & { requestFrame?: () => void }) | undefined
  video.srcObject = stream
  options.host.append(video)

  const listeners = new Set<() => void>()
  let stats: VideoPipStats = { ...EMPTY_STATS, log: [] }
  let destroyed = false
  const set = (patch: Partial<VideoPipStats>) => { stats = { ...stats, ...patch }; listeners.forEach(listener => listener()) }
  const note = (line: string) => {
    const time = new Date().toLocaleTimeString('ko-KR', { hour12: false })
    if (debug) console.info(`[미니 모드 ${variant}] ${time} ${line}`)
    set({ log: [...stats.log, `${time} ${line}`].slice(debug ? -16 : -8) })
  }
  // Variant d: the picture through Media Source Extensions (a finite, seekable video).
  const mse = variant === 'd' ? startMseSource(video, stream, note) : null

  // The frame clock: a Worker's timer keeps its pace while the page is hidden (the page's animation frames stop and
  // its timers slow down); its messages still reach the page (real Safari, 2026-12-01: 22 fps with other apps in front).
  let worker: Worker | null = null
  let pageTimer = 0
  let drawTotal = 0
  let drawCount = 0
  let hiddenSince: { at: number; frames: number } | null = null
  const tick = () => {
    if (destroyed || !ctx) return
    const now = performance.now()
    try { options.paint(ctx, now, stats.status === 'open', stats) } catch (error) { set({ error: String(error) }); return }
    if (manual) track?.requestFrame?.()
    drawTotal += performance.now() - now; drawCount++
    stats.frames++
    if (doc.hidden) stats.hiddenFrames++
    if (drawCount >= 15) { set({ drawMs: +(drawTotal / drawCount).toFixed(2) }); drawTotal = 0; drawCount = 0 }
  }
  const view = doc.defaultView ?? window
  const setRate = (rate: number) => {
    const interval = Math.round(1000 / rate)
    if (worker) { worker.postMessage(interval); return }
    view.clearInterval(pageTimer)
    pageTimer = view.setInterval(tick, interval)
  }
  try {
    const source = 'let t=0;onmessage=e=>{clearInterval(t);if(e.data>0)t=setInterval(()=>postMessage(0),e.data)}'
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
    worker = new Worker(url)
    URL.revokeObjectURL(url)
    worker.onmessage = tick
  } catch {
    worker = null
  }

  const countVideoFrame = () => {
    if (destroyed) return
    stats.videoFrames++
    video.requestVideoFrameCallback?.(countVideoFrame)
  }
  video.requestVideoFrameCallback?.(countVideoFrame)

  const onVisibility = () => {
    if (doc.hidden) { hiddenSince = { at: performance.now(), frames: stats.frames }; return }
    if (!hiddenSince) return
    const lastHidden = { seconds: +((performance.now() - hiddenSince.at) / 1000).toFixed(1), frames: stats.frames - hiddenSince.frames }
    hiddenSince = null
    set({ lastHidden })
  }
  doc.addEventListener('visibilitychange', onVisibility)

  const inPip = () => doc.pictureInPictureElement === video || video.webkitPresentationMode === 'picture-in-picture'
  const setStatus = (status: VideoPipStatus, error?: string) => {
    if (stats.status === status) return
    set({ status, ...(error ? { error } : {}) })
    setRate(status === 'open' || options.live ? fps : VIDEO_PIP_WARM_FPS)
    if (status === 'open') claimMediaSession()
    if (status === 'idle') releaseMediaSession()
    options.onStatus?.(status, error)
  }
  const entered = () => { note('PiP 열림'); setStatus('open') }
  const left = () => { note('PiP 닫힘'); setStatus('idle') }
  const presentation = () => {
    const mode = video.webkitPresentationMode
    note(`presentation: ${mode}`)
    if (mode === 'picture-in-picture') setStatus('open')
    else if (mode === 'inline' && stats.status === 'open') setStatus('idle')
  }
  // The window's ⏯ may pause the video itself instead of calling the Media Session handler: the same button (her
  // voice off), and the picture keeps moving. Closing the window can pause it just before it leaves PiP, so only a
  // pause while the video is still in the window counts.
  let handled = 0
  const paused = () => {
    if (destroyed || stats.status !== 'open') return
    view.setTimeout(() => {
      if (destroyed || stats.status !== 'open' || !inPip() || !video.paused) return
      void video.play().catch(() => {})
      if (performance.now() - handled < 400) return
      note('video pause 이벤트')
      options.actions?.().pause?.()
    }, 200)
  }
  // Likewise the ⟲10 / ⟳10 buttons may seek the video instead of calling the handlers (a live stream cannot move).
  let lastTime = 0
  let lastWall = performance.now()
  const media = () => `t=${video.currentTime.toFixed(2)} dur=${video.duration} rate=${video.playbackRate}`
  const seekAction = (to: number, from: number): VideoPipAction => to < from ? 'seekbackward' : 'seekforward'
  const fromButton = (action: VideoPipAction, how: string) => {
    if (destroyed || stats.status !== 'open' || performance.now() - handled < 400) return
    handled = performance.now()
    note(`${how} → ${action}`)
    options.actions?.()[action]?.()
  }
  const timeupdate = () => {
    const now = performance.now()
    const expected = lastTime + (now - lastWall) / 1000
    const jump = video.currentTime - expected
    // A jump of seconds that playback alone does not explain (variant c reads it as the button).
    if (debug && Math.abs(jump) > 3 && !mse?.isOwnSeek()) {
      note(`currentTime 점프 ${jump.toFixed(1)}s (${media()})`)
      if (variant === 'c') fromButton(jump < 0 ? 'seekbackward' : 'seekforward', 'currentTime 점프')
    }
    lastTime = video.currentTime
    lastWall = now
  }
  const seeking = () => {
    if (mse?.isOwnSeek()) return
    if (debug) note(`seeking (${media()}, 이전 t=${lastTime.toFixed(2)})`)
    fromButton(seekAction(video.currentTime, lastTime), 'video seeking')
    // Variant d: back to the live edge after the button (the picture must stay current).
    if (mse) view.setTimeout(() => { if (!destroyed) mse.seekLive() }, 0)
  }
  // Every other video event, for the log (diagnostics only).
  const DEBUG_EVENTS = ['seeked', 'ratechange', 'pause', 'play', 'playing', 'waiting', 'stalled', 'durationchange', 'loadedmetadata', 'emptied', 'error'] as const
  const logEvent = (event: Event) => { if (!mse?.isOwnSeek()) note(`video ${event.type} (${media()})`) }
  if (debug) for (const type of DEBUG_EVENTS) video.addEventListener(type, logEvent)
  video.addEventListener('enterpictureinpicture', entered)
  video.addEventListener('leavepictureinpicture', left)
  video.addEventListener('webkitpresentationmodechanged', presentation)
  video.addEventListener('pause', paused)
  video.addEventListener('timeupdate', timeupdate)
  video.addEventListener('seeking', seeking)

  const session = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined
  let claimed: VideoPipAction[] = []
  function claimMediaSession() {
    if (!session) return
    try {
      const metadata = options.metadata?.()
      session.metadata = metadata
        ? new MediaMetadata({ title: metadata.title, artist: metadata.artist ?? '', artwork: metadata.artwork ? [{ src: metadata.artwork }] : [] })
        : null
    } catch { /* Metadata is decoration. */ }
    claimed = []
    for (const [action, handler] of Object.entries(options.actions?.() ?? {}) as [VideoPipAction, () => void][]) {
      try {
        session.setActionHandler(action as MediaSessionAction, (details: MediaSessionActionDetails) => {
          handled = performance.now()
          note(`mediaSession: ${action}${details?.seekOffset ? ` offset=${details.seekOffset}` : ''}`)
          handler()
        })
        claimed.push(action)
      } catch { note(`mediaSession ${action} 없음`) }
    }
    if (variant === 'b') claimPosition()
  }
  // Variant b: a finite timeline for Media Session (a live stream has none), and `seekto` read as the buttons.
  let positionTimer = 0
  const positionStart = performance.now()
  const POSITION_DURATION = 24 * 60 * 60
  function claimPosition() {
    if (!session) return
    const update = () => {
      const position = Math.min(POSITION_DURATION - 1, 60 + (performance.now() - positionStart) / 1000)
      try { session.setPositionState?.({ duration: POSITION_DURATION, position, playbackRate: 1 }) } catch (error) { note(`setPositionState 실패 ${String(error)}`) }
      return position
    }
    update()
    note('b: setPositionState 켬')
    positionTimer = view.setInterval(update, 1000)
    try {
      session.setActionHandler('seekto', details => {
        const position = 60 + (performance.now() - positionStart) / 1000
        note(`mediaSession: seekto ${details.seekTime?.toFixed(1)} (지금 ${position.toFixed(1)})`)
        fromButton(seekAction(details.seekTime ?? position, position), 'seekto')
        update()
      })
      claimed.push('seekto' as VideoPipAction)
    } catch { note('mediaSession seekto 없음') }
  }
  function releaseMediaSession() {
    if (!session) return
    for (const action of claimed) {
      try { session.setActionHandler(action as MediaSessionAction, null) } catch { /* Not set. */ }
    }
    claimed = []
    view.clearInterval(positionTimer)
    try { session.setPositionState?.() } catch { /* Nothing to clear. */ }
    try { session.metadata = null } catch { /* Nothing to clear. */ }
  }

  setRate(options.live ? fps : VIDEO_PIP_WARM_FPS)
  tick()
  // Never awaited: a stream video's play() may never settle (seen in WebKit and Chrome, spike).
  void video.play().catch(() => {})

  function close() {
    if (stats.status === 'idle') return
    if (doc.pictureInPictureElement === video) void doc.exitPictureInPicture().catch(() => {})
    else if (video.webkitPresentationMode === 'picture-in-picture') video.webkitSetPresentationMode?.('inline')
    setStatus('idle')
  }

  return {
    video,
    stream,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
    getStats: () => stats,
    /** The video has a frame: PiP can open. */
    get ready() { return video.readyState >= 1 },
    get destroyed() { return destroyed },
    /** Inside the click: nothing is awaited before the request (user activation). */
    open(): boolean {
      if (destroyed) return false
      if (stats.status === 'open') return true
      setRate(fps)
      tick()
      void video.play().catch(() => {})
      set({ status: 'opening', error: '' })
      if (typeof video.requestPictureInPicture === 'function' && doc.pictureInPictureEnabled !== false) {
        video.requestPictureInPicture().then(
          () => { if (stats.status !== 'open') setStatus('open') },
          (error: unknown) => {
            const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
            note(`열기 실패: ${message}`)
            setStatus('idle', message)
          },
        )
        return true
      }
      if (typeof video.webkitSetPresentationMode === 'function') {
        try { video.webkitSetPresentationMode('picture-in-picture'); return true } catch (error) { setStatus('idle', String(error)); return false }
      }
      setStatus('idle', 'unsupported')
      return false
    },
    close,
    /** Media Session's ⏯ icon follows her voice (`playing`: on). */
    setPlaybackState(state: 'playing' | 'paused') {
      if (session && stats.status === 'open') try { session.playbackState = state } catch { /* Decoration. */ }
    },
    /** Video-call buttons' state, where Safari shows them. */
    setDevices(state: { microphone?: boolean; camera?: boolean }) {
      if (!session || stats.status !== 'open') return
      const s = session as MediaSession & { setMicrophoneActive?: (on: boolean) => void; setCameraActive?: (on: boolean) => void }
      try { if (state.microphone !== undefined) s.setMicrophoneActive?.(state.microphone) } catch { /* Not supported. */ }
      try { if (state.camera !== undefined) s.setCameraActive?.(state.camera) } catch { /* Not supported. */ }
    },
    /** Everything off and released: clock, stream, video, Media Session. */
    destroy() {
      if (destroyed) return
      close()
      destroyed = true
      worker?.terminate()
      worker = null
      view.clearInterval(pageTimer)
      doc.removeEventListener('visibilitychange', onVisibility)
      video.removeEventListener('enterpictureinpicture', entered)
      video.removeEventListener('leavepictureinpicture', left)
      video.removeEventListener('webkitpresentationmodechanged', presentation)
      video.removeEventListener('pause', paused)
      video.removeEventListener('timeupdate', timeupdate)
      video.removeEventListener('seeking', seeking)
      for (const type of DEBUG_EVENTS) video.removeEventListener(type, logEvent)
      releaseMediaSession()
      mse?.destroy()
      stream.getTracks().forEach(item => item.stop())
      video.pause()
      video.srcObject = null
      video.remove()
      listeners.clear()
    },
  }
}
