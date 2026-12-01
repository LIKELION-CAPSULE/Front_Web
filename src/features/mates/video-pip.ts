/**
 * 미니 모드(보기 전용) — Safari (docs/SAFARI_MINI_MODE.md). Safari has no Document Picture-in-Picture, so the call is
 * drawn into a canvas, the canvas is encoded and played back as a finite video (video-pip-mse.ts; the live stream
 * when that cannot run), and the video goes into Safari's ordinary video PiP window. Nothing in it can be typed or
 * tapped; the window's own buttons — ⏯, and ⟲10 / ⟳10 for the finite video — are mapped (`videoPipActions`), and the
 * picture says what each does.
 *
 * Only where Document PiP is missing and WebKit's video PiP is there (desktop Safari); Chrome · Edge · Firefox 151+
 * keep the Document PiP 미니 모드 untouched.
 */

import { startMseSource, type MseMetrics, type MseSource, type MseTuning } from './video-pip-mse.ts'

/**
 * Frames per second while the PiP window is open. 24: the live stream at about 22 fps looked smooth in real Safari
 * (2026-12-01); 15 looked choppy through the MSE video. Costs more than 15 (docs §6-3).
 */
export const VIDEO_PIP_FPS = 24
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
 * Development tuning for smoothness (real Safari, 2026-12-01: the MSE video stuttered): `pipFps` 15|24|30, `pipSlice`
 * (recorder piece, ms), `pipBitrate` (bits/s), `pipType` (`mp4` H.264 Baseline, `main` H.264 Main, `webm`, or a full
 * MIME type), `pipLatency` (s held behind the newest frame), `pipSource=stream` (the live stream, ⏯ only, to compare).
 */
export type VideoPipTune = { fps?: number; source?: 'stream'; mse?: MseTuning }
export type VideoPipDevFlags = {
  /** Diagnostics panel, the frame line in the picture, every video event and button in the log (`?safariPip=debug`). */
  debug: boolean
  /** Also where Document PiP exists, e.g. Chrome (`?safariPip=force`), to try it without Safari. */
  force: boolean
  tune: VideoPipTune
}
const NO_FLAGS: VideoPipDevFlags = { debug: false, force: false, tune: {} }
const TYPE_NAMES: Record<string, string> = { mp4: 'video/mp4;codecs=avc1.42E01E', main: 'video/mp4;codecs=avc1.4D401F', webm: 'video/webm;codecs=vp8' }

/** The tuning in the address (development). */
export function readVideoPipTune(params: URLSearchParams): VideoPipTune {
  const number = (key: string, min: number, max: number) => {
    const value = Number(params.get(key))
    return params.has(key) && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : undefined
  }
  const tune: VideoPipTune = {}
  const fps = number('pipFps', 5, 30)
  if (fps) tune.fps = Math.round(fps)
  if (params.get('pipSource') === 'stream') tune.source = 'stream'
  const mse: MseTuning = {}
  const slice = number('pipSlice', 50, 2000)
  if (slice) mse.sliceMs = Math.round(slice)
  const bitrate = number('pipBitrate', 200_000, 20_000_000)
  if (bitrate) mse.bitrate = Math.round(bitrate)
  const latency = number('pipLatency', 0.1, 5)
  if (latency) mse.latency = latency
  if (params.get('pipRequest') === '1') mse.requestData = true
  if (params.get('pipRequest') === '0') mse.requestData = false
  const type = params.get('pipType')
  if (type) mse.type = TYPE_NAMES[type] ?? type
  if (Object.keys(mse).length) tune.mse = mse
  return tune
}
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
      return { debug: saved?.debug === true, force: saved?.force === true, tune: saved?.tune ?? {} }
    } catch { return NO_FLAGS }
  }
  const words = value.split(',')
  const flags = { debug: words.includes('debug'), force: words.includes('force'), tune: readVideoPipTune(new URLSearchParams(search)) }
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
}
export type VideoPipAction = 'play' | 'pause' | 'seekbackward' | 'seekforward'

/**
 * The PiP window's buttons (real Safari, 2026-12-01): ⏯ = 메이트 음성 켜기·끄기 always; ⟲10 = 말하기 (start / stop and
 * send) and ⟳10 = 쓰다듬기 only for the finite video (`seekButtons`) — for a live stream Safari's ±10 do nothing.
 * The picture's bottom line says what they do (Safari draws them as media buttons).
 */
export function videoPipActions(handlers: VideoPipHandlers, seekButtons: boolean): Partial<Record<VideoPipAction, () => void>> {
  const actions: Partial<Record<VideoPipAction, () => void>> = {
    play: () => handlers.setVoice(true),
    pause: () => handlers.setVoice(false),
  }
  if (!seekButtons) return actions
  if (handlers.toggleTalk) actions.seekbackward = handlers.toggleTalk
  if (handlers.tap) actions.seekforward = handlers.tap
  return actions
}

/**
 * A seek of the finite video read as one of the window's ±10 buttons: about ten seconds back or forward. Other moves
 * (dragging a timeline, if Safari shows one) do nothing; the video goes back to the live edge either way.
 */
export function seekButton(from: number, to: number): 'seekbackward' | 'seekforward' | null {
  const delta = to - from
  if (Math.abs(delta) < 5 || Math.abs(delta) > 15) return null
  return delta < 0 ? 'seekbackward' : 'seekforward'
}

export type VideoPipStatus = 'idle' | 'opening' | 'open'
export type VideoPipPerf = {
  fps: number
  /** Frames drawn per second, frames the video showed per second (requestVideoFrameCallback). */
  drawFps: number
  shownFps: number
  /** getVideoPlaybackQuality per second: frames decoded / dropped (where the browser reports them). */
  decodedFps: number | null
  droppedFps: number | null
  mse: MseMetrics | null
}
export type VideoPipStats = {
  status: VideoPipStatus
  /** The video's source: the finite MSE video (±10 buttons work) or the live stream (⏯ only); none yet while starting. */
  source: 'mse' | 'stream' | 'starting'
  /** Frames drawn in total / while the page was hidden (another tab or app in front). */
  frames: number
  hiddenFrames: number
  /** Frames the <video> presented (requestVideoFrameCallback). */
  videoFrames: number
  /** Mean time to draw one frame (ms). */
  drawMs: number
  /** The last hidden stretch: how long, how many frames drawn. */
  lastHidden: { seconds: number; frames: number } | null
  /** Once a second (diagnostics): frames drawn and shown, and the MSE pipeline's numbers. */
  perf: VideoPipPerf | null
  /** Buttons and video events (newest last). */
  log: string[]
  error: string
}
const EMPTY_STATS: VideoPipStats = {
  status: 'idle', source: 'starting', frames: 0, hiddenFrames: 0, videoFrames: 0, drawMs: 0, lastHidden: null, perf: null, log: [], error: '',
}

export type VideoPipController = ReturnType<typeof createVideoPipController>

const DEBUG_EVENTS = ['seeking', 'seeked', 'pause', 'play', 'playing', 'waiting', 'stalled', 'durationchange', 'loadedmetadata', 'emptied', 'error'] as const

/**
 * The canvas → (encoded, MSE) video → PiP pipeline, made when it may be needed (warm-up) and destroyed whole when the
 * window closes or the call ends (`destroy`: frame clock, recorder, media source, object URL, stream track, video,
 * Media Session handlers). `paint` draws one frame (scaled to CSS pixels). `open` must run inside the click.
 */
export function createVideoPipController(options: {
  /** Where the <video> lives while inline (Safari may not play or present a video that is not in the page). */
  host: HTMLElement
  paint: (ctx: CanvasRenderingContext2D, now: number, open: boolean, stats: VideoPipStats) => void
  /** Status changes (open / closed / failed). */
  onStatus?: (status: VideoPipStatus, error?: string) => void
  /** The PiP window's buttons (read when it opens, and when the source falls back). */
  actions?: (seekButtons: boolean) => Partial<Record<VideoPipAction, () => void>>
  metadata?: () => { title: string; artist?: string; artwork?: string }
  /** Keep the warm-up rate at full rate (diagnostics). */
  live?: boolean
  /** Diagnostics (`?safariPip=debug`): every video event and button in the log (and the console). */
  debug?: boolean
  /** Development tuning (`readVideoPipTune`). */
  tune?: VideoPipTune
}) {
  const debug = Boolean(options.debug)
  const tune = options.tune ?? {}
  const fps = tune.fps ?? VIDEO_PIP_FPS
  const doc = options.host.ownerDocument
  const view = doc.defaultView ?? window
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
  options.host.append(video)

  const listeners = new Set<() => void>()
  let stats: VideoPipStats = { ...EMPTY_STATS, log: [] }
  let destroyed = false
  const set = (patch: Partial<VideoPipStats>) => { stats = { ...stats, ...patch }; listeners.forEach(listener => listener()) }
  const note = (line: string) => {
    const time = new Date().toLocaleTimeString('ko-KR', { hour12: false })
    if (debug) console.info(`[미니 모드] ${time} ${line}`)
    set({ log: [...stats.log, `${time} ${line}`].slice(debug ? -16 : -8) })
  }

  // The video's source: the finite MSE video, or the live stream (no MSE here, or it failed: ⏯ only).
  let mse: MseSource | null = null
  const streamInstead = (reason?: string) => {
    mse = null
    video.srcObject = stream
    if (reason) note(`실시간 스트림으로 (${reason})`)
    set({ source: 'stream' })
    void video.play().catch(() => {})
    // The window's buttons change: the ±10 ones go.
    if (stats.status === 'open') { releaseMediaSession(); claimMediaSession() }
  }
  mse = tune.source === 'stream' ? null : startMseSource(video, stream, {
    log: debug ? note : undefined,
    onFail: reason => { if (!destroyed) streamInstead(reason) },
    onStart: () => { if (!destroyed) set({ source: 'mse' }) },
    tuning: tune.mse,
  })
  if (!mse) streamInstead(debug ? (tune.source === 'stream' ? 'pipSource=stream' : 'MSE·MediaRecorder 없음') : undefined)

  // The frame clock: a Worker's timer keeps its pace while the page is hidden (the page's animation frames stop and
  // its timers slow down); its messages still reach the page (real Safari, 2026-12-01: 22 fps with other apps in front).
  let worker: Worker | null = null
  let pageTimer = 0
  let drawTotal = 0
  let drawCount = 0
  let hiddenSince: { at: number; frames: number } | null = null
  let perfAt = performance.now()
  let perfFrames = 0
  let perfShown = 0
  let perfDecoded = 0
  let perfDropped = 0
  const tick = () => {
    if (destroyed || !ctx) return
    const now = performance.now()
    try { options.paint(ctx, now, stats.status === 'open', stats) } catch (error) { set({ error: String(error) }); return }
    if (manual) track?.requestFrame?.()
    drawTotal += performance.now() - now; drawCount++
    stats.frames++
    if (doc.hidden) stats.hiddenFrames++
    if (drawCount >= 15) { stats.drawMs = +(drawTotal / drawCount).toFixed(2); drawTotal = 0; drawCount = 0 }
    // Diagnostics, once a second: drawn and shown frames, decoded and dropped, the MSE pipeline.
    if (debug && now - perfAt >= 1000) {
      const seconds = (now - perfAt) / 1000
      const quality = video.getVideoPlaybackQuality?.()
      const perf: VideoPipPerf = {
        fps,
        drawFps: +((stats.frames - perfFrames) / seconds).toFixed(1),
        shownFps: +((stats.videoFrames - perfShown) / seconds).toFixed(1),
        decodedFps: quality ? +((quality.totalVideoFrames - perfDecoded) / seconds).toFixed(1) : null,
        droppedFps: quality ? +((quality.droppedVideoFrames - perfDropped) / seconds).toFixed(1) : null,
        mse: mse?.measure() ?? null,
      }
      perfAt = now; perfFrames = stats.frames; perfShown = stats.videoFrames
      perfDecoded = quality?.totalVideoFrames ?? 0; perfDropped = quality?.droppedVideoFrames ?? 0
      set({ perf })
    }
  }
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

  // Frames the video showed; after a jump back to the live edge, how long the picture stood still (diagnostics).
  let lastFrameAt = 0
  let snap: { at: number; lastFrameAt: number } | null = null
  const countVideoFrame = (now: number) => {
    if (destroyed) return
    stats.videoFrames++
    if (snap && debug) note(`되돌리기 뒤 첫 프레임: 프레임 간격 ${Math.round(now - snap.lastFrameAt)}ms (되돌리기부터 ${Math.round(now - snap.at)}ms)`)
    snap = null
    lastFrameAt = now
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
    if (debug) note(`presentation: ${mode}`)
    if (mode === 'picture-in-picture') setStatus('open')
    else if (mode === 'inline' && stats.status === 'open') setStatus('idle')
  }
  const actions = () => options.actions?.(stats.source === 'mse') ?? {}
  // A button handled through Media Session, just now: the video events that may follow are not a second press.
  let handled = -Infinity
  const press = (action: VideoPipAction, how: string) => {
    if (destroyed || stats.status !== 'open' || performance.now() - handled < 400) return
    handled = performance.now()
    note(`${how} → ${action}`)
    actions()[action]?.()
  }
  // The window's ⏯ may pause the video itself instead of calling Media Session: the same button (her voice off), and
  // the picture keeps moving. Closing the window can pause it just before it leaves PiP, so only a pause while the
  // video is still in the window counts.
  const paused = () => {
    if (destroyed || stats.status !== 'open') return
    view.setTimeout(() => {
      if (destroyed || stats.status !== 'open' || !inPip() || !video.paused) return
      void video.play().catch(() => {})
      if (performance.now() - handled < 400) return
      press('pause', 'video pause')
    }, 200)
  }
  // The finite video: Safari's ⟲10 / ⟳10 really move it by ten seconds (real Safari, 2026-12-01). The direction is
  // read as the button, and the video goes straight back to the live edge in the same event (marked as its own seek,
  // so it is not read again), so the picture never shows the past; once more when the seek settles, in case Safari
  // finished its own move after ours. Any other move (a timeline dragged) only goes back.
  let lastTime = 0
  const timeupdate = () => { if (!mse?.isOwnSeek()) lastTime = video.currentTime }
  const backToLive = (source: MseSource) => {
    snap = { at: performance.now(), lastFrameAt }
    source.seekLive()
    lastTime = video.currentTime
    if (video.paused) void video.play().catch(() => {})
  }
  const seeking = () => {
    const source = mse
    if (!source || source.isOwnSeek()) return
    const from = lastTime
    const to = video.currentTime
    const button = seekButton(from, to)
    if (debug) note(`seeking ${from.toFixed(1)} → ${to.toFixed(1)}${button ? '' : ' (버튼 아님)'}`)
    backToLive(source)
    if (button) press(button, 'video seeking')
  }
  const seeked = () => {
    const source = mse
    if (!source || source.isOwnSeek() || !video.buffered.length) return
    const end = video.buffered.end(video.buffered.length - 1)
    if (end - video.currentTime <= 2 && video.currentTime <= end) return
    if (debug) note(`seeked 뒤 라이브에서 ${(end - video.currentTime).toFixed(1)}s 떨어짐 → 다시 되돌림`)
    backToLive(source)
  }
  const media = () => `t=${video.currentTime.toFixed(2)} dur=${video.duration} rate=${video.playbackRate}`
  const logEvent = (event: Event) => { if (!mse?.isOwnSeek()) note(`video ${event.type} (${media()})`) }
  video.addEventListener('enterpictureinpicture', entered)
  video.addEventListener('leavepictureinpicture', left)
  video.addEventListener('webkitpresentationmodechanged', presentation)
  video.addEventListener('pause', paused)
  video.addEventListener('timeupdate', timeupdate)
  video.addEventListener('seeking', seeking)
  video.addEventListener('seeked', seeked)
  if (debug) for (const type of DEBUG_EVENTS) video.addEventListener(type, logEvent)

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
    for (const action of Object.keys(actions()) as VideoPipAction[]) {
      try {
        session.setActionHandler(action, () => {
          if (debug) note(`mediaSession: ${action}`)
          handled = -Infinity
          press(action, 'mediaSession')
          if (mse && (action === 'seekbackward' || action === 'seekforward')) backToLive(mse)
        })
        claimed.push(action)
      } catch { if (debug) note(`mediaSession ${action} 없음`) }
    }
  }
  function releaseMediaSession() {
    if (!session) return
    for (const action of claimed) {
      try { session.setActionHandler(action, null) } catch { /* Not set. */ }
    }
    claimed = []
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
    /** Everything off and released: clock, recorder, media source, object URL, stream, video, Media Session. */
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
      video.removeEventListener('seeked', seeked)
      for (const type of DEBUG_EVENTS) video.removeEventListener(type, logEvent)
      releaseMediaSession()
      mse?.destroy()
      mse = null
      stream.getTracks().forEach(item => item.stop())
      video.pause()
      video.srcObject = null
      video.removeAttribute('src')
      video.remove()
      listeners.clear()
    },
  }
}
