/**
 * 미니 모드(보기 전용) — Safari (docs/SAFARI_MINI_MODE.md). Safari has no Document Picture-in-Picture, so the call is
 * drawn into a canvas, the canvas streams live into a muted <video>, and the video goes into Safari's ordinary video
 * PiP window. Nothing in it can be typed or tapped; the window's buttons are mapped by `videoPipActions` — ⏯ reaches
 * the page (real Safari, 2026-12-01); ⟳10 is mapped too in case it ever does (it did not for a live stream) — and the
 * picture says what they do.
 *
 * Only where Document PiP is missing and WebKit's video PiP is there (desktop Safari); Chrome · Edge · Firefox 151+
 * keep the Document PiP 미니 모드 untouched.
 */

/** Frames per second while the PiP window is open (real Safari, 2026-12-01: the live stream at about 22 fps looked smooth). */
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
 * Diagnostics only (`?safariPip=debug,v1` …): which buttons Safari's PiP window shows (real Safari, 2026-12-01: ⟳10 did
 * nothing for the live stream; the wish is no ±10 at all).
 * v1: ±10 and timeline handlers cleared (`seekbackward` · `seekforward` · `seekto` = null), only ⏯, no metadata.
 * v2: v1 + ⏮ ⏭ (`previoustrack` = nothing, `nexttrack` = 쓰다듬기) — Safari may show those in place of ±10.
 * v3: v2 + Media Session metadata (title = her name, artist 「CAPSULE」) and `playbackState`.
 * v4: v3 + the video's `disableRemotePlayback`, `controlsList` (`nodownload noplaybackrate noremoteplayback`),
 *     `x-webkit-airplay="deny"`.
 */
export type VideoPipButtons = 'v1' | 'v2' | 'v3' | 'v4'
const BUTTON_VARIANTS: readonly VideoPipButtons[] = ['v1', 'v2', 'v3', 'v4']
export type VideoPipDevFlags = {
  /** Diagnostics panel, the frame line in the picture, every video event and button in the log (`?safariPip=debug`). */
  debug: boolean
  /** Also where Document PiP exists, e.g. Chrome (`?safariPip=force`), to try it without Safari. */
  force: boolean
  /** A button variant to try (diagnostics), or null: as shipped. */
  buttons: VideoPipButtons | null
}
const NO_FLAGS: VideoPipDevFlags = { debug: false, force: false, buttons: null }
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
      return { debug: saved?.debug === true, force: saved?.force === true, buttons: BUTTON_VARIANTS.find(item => item === saved?.buttons) ?? null }
    } catch { return NO_FLAGS }
  }
  const words = value.split(',')
  const flags = { debug: words.includes('debug'), force: words.includes('force'), buttons: BUTTON_VARIANTS.find(item => words.includes(item)) ?? null }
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
  /** 메이트 음성 on / off: ⏯ only where there is no speech recognition. */
  setVoice: (on: boolean) => void
  /** 말하기: start listening, or stop (and send). Absent: no speech recognition here (or the call is ending). */
  toggleTalk?: () => void
  /** 쓰다듬기 (the tab's own tap, with its cooldown). */
  tap?: () => void
}
export type VideoPipAction = 'play' | 'pause' | 'seekforward' | 'nexttrack' | 'seekbackward' | 'previoustrack'
/** What ⏯ does: 말하기 where speech recognition is there, else 메이트 음성 (the picture's bottom line names it). */
export const videoPipPlayLabel = (talk: boolean) => (talk ? '말하기' : '음성')
/** What a button is in the log: 「쓰다듬기 ← mediaSession seekforward」. */
export const VIDEO_PIP_ACTION_LABEL: Record<VideoPipAction, string> = {
  play: '⏯', pause: '⏯', seekforward: '쓰다듬기', nexttrack: '쓰다듬기', seekbackward: '무동작', previoustrack: '무동작',
}

/**
 * The PiP window's buttons (user decisions, 2026-12-01):
 * - ⏯ = 말하기 — pressed once to listen, once more to send (Safari shows it as play/pause: both are the same press).
 *   Without speech recognition it stays 메이트 음성 켜기·끄기.
 * - ⟳10 / ⏭ = 쓰다듬기, in case Safari ever sends them for a live stream (real Safari, 2026-12-01: it did not).
 * - ⟲10 / ⏮ = nothing (taken, so Safari does nothing of its own; a live stream never shows the past anyway).
 */
export function videoPipActions(handlers: VideoPipHandlers): Record<VideoPipAction, () => void> {
  const talk = handlers.toggleTalk
  const nothing = () => {}
  const tap = handlers.tap ?? nothing
  return {
    ...(talk ? { play: talk, pause: talk } : { play: () => handlers.setVoice(true), pause: () => handlers.setVoice(false) }),
    seekforward: tap,
    nexttrack: tap,
    seekbackward: nothing,
    previoustrack: nothing,
  }
}

export type VideoPipStatus = 'idle' | 'opening' | 'open'
/** Once a second (diagnostics): frames drawn and shown. */
export type VideoPipPerf = {
  fps: number
  /** Frames drawn per second, frames the video showed per second (requestVideoFrameCallback). */
  drawFps: number
  shownFps: number
  /** getVideoPlaybackQuality per second: frames decoded / dropped (where the browser reports them). */
  decodedFps: number | null
  droppedFps: number | null
}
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
  perf: VideoPipPerf | null
  /** Buttons and video events (newest last). */
  log: string[]
  error: string
}
const EMPTY_STATS: VideoPipStats = { status: 'idle', frames: 0, hiddenFrames: 0, videoFrames: 0, drawMs: 0, lastHidden: null, perf: null, log: [], error: '' }

export type VideoPipController = ReturnType<typeof createVideoPipController>

const DEBUG_EVENTS = ['seeked', 'pause', 'play', 'playing', 'waiting', 'stalled', 'ratechange', 'loadedmetadata', 'emptied', 'error'] as const

/**
 * The canvas → live stream → <video> → PiP pipeline, made when it may be needed (warm-up) and destroyed whole when the
 * window closes or the call ends (`destroy`: frame clock, stream track, video, Media Session handlers).
 * `paint` draws one frame (scaled to CSS pixels). `open` must run inside the click (user activation).
 */
export function createVideoPipController(options: {
  /** Where the <video> lives while inline (Safari may not play or present a video that is not in the page). */
  host: HTMLElement
  paint: (ctx: CanvasRenderingContext2D, now: number, open: boolean, stats: VideoPipStats) => void
  /** Status changes (open / closed / failed). */
  onStatus?: (status: VideoPipStatus, error?: string) => void
  /** The PiP window's ⏯ (read when it opens). */
  actions?: () => Partial<Record<VideoPipAction, () => void>>
  metadata?: () => { title: string; artist?: string; artwork?: string }
  /** Keep the warm-up rate at full rate (diagnostics). */
  live?: boolean
  /** Diagnostics (`?safariPip=debug`): every video event and button in the log (and the console). */
  debug?: boolean
  /** Diagnostics: a button variant to try (`VideoPipButtons`). */
  buttons?: VideoPipButtons | null
}) {
  const debug = Boolean(options.debug)
  const buttons = options.buttons ?? null
  /** Metadata and ⏯'s state are set as shipped, and in v3 / v4 (v1 / v2 leave them out). */
  const decorated = buttons !== 'v1' && buttons !== 'v2'
  const fps = VIDEO_PIP_FPS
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
  if (buttons === 'v4') {
    ;(video as WebkitVideo & { disableRemotePlayback?: boolean }).disableRemotePlayback = true
    video.setAttribute('controlsList', 'nodownload noplaybackrate noremoteplayback')
    video.setAttribute('x-webkit-airplay', 'deny')
  }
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
    if (debug) console.info(`[미니 모드] ${time} ${line}`)
    set({ log: [...stats.log, `${time} ${line}`].slice(debug ? -16 : -8) })
  }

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
    // Diagnostics, once a second: frames drawn and shown, decoded and dropped.
    if (debug && now - perfAt >= 1000) {
      const seconds = (now - perfAt) / 1000
      const quality = video.getVideoPlaybackQuality?.()
      const perf: VideoPipPerf = {
        fps,
        drawFps: +((stats.frames - perfFrames) / seconds).toFixed(1),
        shownFps: +((stats.videoFrames - perfShown) / seconds).toFixed(1),
        decodedFps: quality ? +((quality.totalVideoFrames - perfDecoded) / seconds).toFixed(1) : null,
        droppedFps: quality ? +((quality.droppedVideoFrames - perfDropped) / seconds).toFixed(1) : null,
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
    if (debug) note(`presentation: ${mode}`)
    if (mode === 'picture-in-picture') setStatus('open')
    else if (mode === 'inline' && stats.status === 'open') setStatus('idle')
  }
  // One press of ⏯, however it arrives (Media Session, or the video paused by the window): not twice within 400 ms.
  let handled = -Infinity
  const press = (action: VideoPipAction, how: string) => {
    if (destroyed || stats.status !== 'open' || performance.now() - handled < 400) return
    handled = performance.now()
    note(`${VIDEO_PIP_ACTION_LABEL[action]} ← ${how} ${action}`)
    options.actions?.()[action]?.()
  }
  // The window's ⏯ may pause the video itself instead of calling Media Session: the same press, and the picture keeps
  // moving. Closing the window can pause it just before it leaves PiP, so only a pause while still in the window counts.
  const paused = () => {
    if (destroyed || stats.status !== 'open') return
    view.setTimeout(() => {
      if (destroyed || stats.status !== 'open' || !inPip() || !video.paused) return
      void video.play().catch(() => {})
      if (performance.now() - handled < 400) return
      press('pause', 'video pause')
    }, 200)
  }
  // ⟳10 / ⟲10 might also move the video instead of calling Media Session (they did nothing for a live stream in real
  // Safari, 2026-12-01; watched in case): a seek, or a jump of the time playback alone does not explain.
  let lastTime = 0
  let lastWall = performance.now()
  const media = () => `t=${video.currentTime.toFixed(2)} dur=${video.duration} rate=${video.playbackRate}`
  const seeking = () => {
    const delta = video.currentTime - lastTime
    if (debug) note(`video seeking (${media()}, 이전 t=${lastTime.toFixed(2)})`)
    if (Math.abs(delta) >= 1) press(delta > 0 ? 'seekforward' : 'seekbackward', 'video seeking')
    lastTime = video.currentTime
    lastWall = performance.now()
  }
  const timeupdate = () => {
    const now = performance.now()
    const jump = video.currentTime - (lastTime + (now - lastWall) / 1000)
    if (Math.abs(jump) > 3) press(jump > 0 ? 'seekforward' : 'seekbackward', 'currentTime 점프')
    lastTime = video.currentTime
    lastWall = now
  }
  const logEvent = (event: Event) => note(`video ${event.type} (${media()})`)
  video.addEventListener('enterpictureinpicture', entered)
  video.addEventListener('leavepictureinpicture', left)
  video.addEventListener('webkitpresentationmodechanged', presentation)
  video.addEventListener('pause', paused)
  video.addEventListener('seeking', seeking)
  video.addEventListener('timeupdate', timeupdate)
  if (debug) for (const type of DEBUG_EVENTS) video.addEventListener(type, logEvent)

  const session = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined
  let claimed: string[] = []
  function claimMediaSession() {
    if (!session) return
    try {
      const metadata = decorated ? options.metadata?.() : null
      session.metadata = metadata
        ? new MediaMetadata({
          title: metadata.title,
          artist: buttons ? 'CAPSULE' : metadata.artist ?? '',
          artwork: metadata.artwork && !buttons ? [{ src: metadata.artwork }] : [],
        })
        : null
    } catch { /* Metadata is decoration. */ }
    claimed = []
    // A button variant (diagnostics): only these, and the ±10 / timeline handlers cleared.
    const allowed: readonly VideoPipAction[] | null = buttons === null ? null
      : buttons === 'v1' ? ['play', 'pause'] : ['play', 'pause', 'previoustrack', 'nexttrack']
    if (buttons) {
      for (const action of ['seekbackward', 'seekforward', 'seekto'] as const) {
        try { session.setActionHandler(action, null) } catch { /* Not supported. */ }
      }
      note(`버튼 변형 ${buttons}: ${allowed!.join('·')}${decorated ? ' + metadata·playbackState' : ''}${buttons === 'v4' ? ' + video 속성' : ''}`)
    }
    for (const action of Object.keys(options.actions?.() ?? {}) as VideoPipAction[]) {
      if (allowed && !allowed.includes(action)) continue
      try {
        // One press however it arrives (Media Session, the video paused or moved): not twice within 400 ms.
        session.setActionHandler(action, () => press(action, 'mediaSession'))
        claimed.push(action)
      } catch { if (debug) note(`mediaSession ${action} 없음`) }
    }
    // Diagnostics: would Safari send `seekto` (a timeline) for this video? Logged only.
    if (debug && !buttons) {
      try {
        session.setActionHandler('seekto', details => note(`mediaSession: seekto ${details?.seekTime ?? ''} (동작 없음)`))
        claimed.push('seekto')
      } catch { note('mediaSession seekto 없음') }
    }
  }
  function releaseMediaSession() {
    if (!session) return
    for (const action of claimed) {
      try { session.setActionHandler(action as MediaSessionAction, null) } catch { /* Not set. */ }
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
    /** Media Session's ⏯ icon: `paused` while listening (말하기), else `playing`; or her voice where ⏯ is 음성. */
    setPlaybackState(state: 'playing' | 'paused') {
      if (session && stats.status === 'open' && decorated) try { session.playbackState = state } catch { /* Decoration. */ }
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
      video.removeEventListener('seeking', seeking)
      video.removeEventListener('timeupdate', timeupdate)
      for (const type of DEBUG_EVENTS) video.removeEventListener(type, logEvent)
      releaseMediaSession()
      stream.getTracks().forEach(item => item.stop())
      video.pause()
      video.srcObject = null
      video.remove()
      listeners.clear()
    },
  }
}
