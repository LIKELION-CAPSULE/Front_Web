/**
 * 미니 모드(보기 전용)'s video source in Safari (docs/SAFARI_MINI_MODE.md): the canvas stream is encoded (MediaRecorder,
 * short pieces) and played back through Media Source Extensions with a long, finite timeline — not as a live stream
 * (`srcObject`). Real Safari, 2026-12-01: only such a video gets the PiP window's ⟲10 / ⟳10 buttons through to the
 * page (as the video seeking); a live stream ignores them.
 *
 * Smoothness (real Safari, 2026-12-01: the first version stuttered): the playhead is held about `latency` behind the
 * newest frame by nudging the playback rate (0.94–1.08), not by seeking — a seek waits for a keyframe and a playhead
 * at the very edge runs dry between pieces. Only a lag far behind (a stall, a hidden tab) jumps. What is far behind is
 * removed from the buffer, and a failure is reported once so the caller can fall back to the live stream.
 */
export type MseMetrics = {
  type: string
  /** Pieces from the recorder, their total bytes, and the mean gap between them (ms). */
  pieces: number
  bytes: number
  pieceGapMs: number
  /** Buffered seconds, seconds behind the newest frame, the playback rate now. */
  buffered: number
  lag: number
  rate: number
  /** Times the video ran dry (`waiting`) and times it had to jump to catch up. */
  stalls: number
  jumps: number
}
export type MseSource = {
  /** The MIME type in use. */
  readonly type: string
  /** A first piece has been appended (the video can show a frame). */
  readonly started: boolean
  /** Seeks done by this source (keeping to the live edge): not the window's buttons. */
  isOwnSeek(): boolean
  /** Back to the live edge (after the window's button moved the video), marked as this source's own seek. */
  seekLive(): void
  measure(): MseMetrics
  /** Recorder, media source, object URL and the video's source: all let go. */
  destroy(): void
}
export type MseTuning = {
  /** One recorded piece (ms). */
  sliceMs?: number
  /** Encoder bitrate (bits/s). */
  bitrate?: number
  /** Preferred MIME type (tried first when both sides take it). */
  type?: string
  /** Also ask the recorder for its data every `sliceMs` (WebKit hands pieces about once a second otherwise). */
  requestData?: boolean
  /** Seconds the playhead is held behind the newest frame. */
  latency?: number
}

/** Recorder and MSE must both take the type (Safari: H.264 in MP4). */
export const MSE_TYPES = ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1.4D401F', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm'] as const
/** The timeline's length: long and finite (a live stream's is Infinity, and its ±10 buttons do nothing). */
export const MSE_DURATION = 24 * 60 * 60
/**
 * WebKit's recorder hands its pieces about once a second whatever the timeslice (or `requestData`) asks (Playwright
 * WebKit 26.6, 2026-12-01: 1005–1039 ms between pieces at 100 / 200 / 250 / 1000 ms), so the playhead is held 1.2 s
 * behind the newest frame: closer, it runs dry between pieces and the picture stutters (15–31 stalls in 30 s at
 * 0.12–0.5 s; none at 1.2 s).
 */
export const MSE_DEFAULTS = { sliceMs: 1000, bitrate: 2_000_000, latency: 1.2 } as const
/** Buffer kept (s): older than this behind the edge is removed. */
export const MSE_KEEP_SECONDS = 12
const CONTROL_MS = 250
/** No first piece in this long: give up (the caller falls back to the live stream). */
const FIRST_PIECE_MS = 4000

type MseWindow = Window & { MediaSource?: typeof MediaSource; ManagedMediaSource?: typeof MediaSource; MediaRecorder?: typeof MediaRecorder }

/** The type to use here (the preferred one first), or null (no MSE, no MediaRecorder, or no type both take). */
export function mseType(win: MseWindow | undefined = typeof window === 'undefined' ? undefined : window, preferred?: string): string | null {
  const Source = win?.MediaSource ?? win?.ManagedMediaSource
  const Recorder = win?.MediaRecorder
  if (!Source || !Recorder) return null
  try {
    const candidates = preferred ? [preferred, ...MSE_TYPES] : MSE_TYPES
    return candidates.find(type => Recorder.isTypeSupported(type) && Source.isTypeSupported(type)) ?? null
  } catch {
    return null
  }
}

/**
 * The playback rate that brings `lag` (s behind the newest frame) back to `latency` without a seek: a little faster
 * when behind, a little slower when too close to the edge (where the video would run dry), 1 near the target.
 * `jump`: so far behind that only a seek helps.
 */
export function liveRate(lag: number, latency: number): { rate: number; jump: boolean } {
  if (lag > Math.max(2, latency * 4)) return { rate: 1, jump: true }
  if (lag > latency * 1.6) return { rate: 1.08, jump: false }
  if (lag > latency * 1.2) return { rate: 1.04, jump: false }
  if (lag < latency * 0.4) return { rate: 0.94, jump: false }
  return { rate: 1, jump: false }
}

export function startMseSource(video: HTMLVideoElement, stream: MediaStream, options: {
  log?: (line: string) => void
  /** Once, on any failure: the source has let go of everything; the caller puts the live stream back. */
  onFail: (reason: string) => void
  onStart?: () => void
  tuning?: MseTuning
}): MseSource | null {
  const log = options.log ?? (() => {})
  const sliceMs = options.tuning?.sliceMs ?? MSE_DEFAULTS.sliceMs
  const bitrate = options.tuning?.bitrate ?? MSE_DEFAULTS.bitrate
  const latency = options.tuning?.latency ?? MSE_DEFAULTS.latency
  const win = (video.ownerDocument.defaultView ?? window) as MseWindow
  const type = mseType(win, options.tuning?.type)
  const Source = win.MediaSource ?? win.ManagedMediaSource
  const Recorder = win.MediaRecorder
  if (!type || !Source || !Recorder) return null
  const media = new Source()
  const url = URL.createObjectURL(media)
  let recorder: MediaRecorder | null = null
  let buffer: SourceBuffer | null = null
  const queue: Blob[] = []
  let pumping = false
  let ownSeekUntil = 0
  let controlTimer = 0
  let requestTimer = 0
  let firstTimer = 0
  let destroyed = false
  let appended = 0
  let bytes = 0
  let lastPieceAt = 0
  let pieceGap = 0
  let stalls = 0
  let jumps = 0

  const fail = (reason: string) => {
    if (destroyed) return
    log(`MSE 실패: ${reason}`)
    source.destroy()
    options.onFail(reason)
  }
  const updated = (target: SourceBuffer) => new Promise(resolve => target.addEventListener('updateend', resolve, { once: true }))

  const pump = async () => {
    if (pumping || destroyed) return
    pumping = true
    try {
      while (queue.length && buffer && !destroyed) {
        const target: SourceBuffer = buffer
        if (target.updating) await updated(target)
        const data = await queue.shift()!.arrayBuffer()
        if (destroyed) break
        target.appendBuffer(data)
        appended++
        if (appended === 1) {
          await updated(target)
          if (destroyed) break
          win.clearTimeout(firstTimer)
          media.duration = MSE_DURATION
          log(`MSE 첫 조각, duration=${media.duration}`)
          void video.play().catch(() => {})
          options.onStart?.()
        }
      }
    } catch (error) {
      fail(`appendBuffer ${String(error)}`)
    } finally {
      pumping = false
    }
  }

  const edge = () => video.buffered.length ? video.buffered.end(video.buffered.length - 1) : 0
  const jumpTo = (to: number) => {
    ownSeekUntil = performance.now() + 400
    video.currentTime = Math.max(0, to)
    if (video.paused) void video.play().catch(() => {})
  }
  // Held about `latency` behind the newest frame by the playback rate; far behind (a stall, a hidden tab): a jump.
  // What is far behind is removed so memory does not grow over a long call.
  const control = () => {
    if (destroyed || !buffer || !video.buffered.length) return
    const end = edge()
    const lag = end - video.currentTime
    const next = liveRate(lag, latency)
    if (next.jump || video.currentTime > end) { jumps++; jumpTo(end - latency) }
    else if (video.playbackRate !== next.rate) video.playbackRate = next.rate
    if (video.paused && appended) void video.play().catch(() => {})
    // From 0, not from the first range: gaps can leave small old ranges in front.
    if (!buffer.updating && end - video.buffered.start(0) > MSE_KEEP_SECONDS + 2) {
      try { buffer.remove(0, end - MSE_KEEP_SECONDS) } catch { /* Next round. */ }
    }
  }
  const waiting = () => { if (appended && !destroyed) stalls++ }
  video.addEventListener('waiting', waiting)

  const opened = () => {
    if (destroyed) return
    try {
      const added = media.addSourceBuffer(type)
      // Pieces in arrival order, whatever their own timestamps.
      added.mode = 'sequence'
      added.addEventListener('error', () => fail('SourceBuffer error'))
      buffer = added
      recorder = new Recorder(stream, { mimeType: type, videoBitsPerSecond: bitrate })
      recorder.ondataavailable = event => {
        if (!event.data.size) return
        const now = performance.now()
        if (lastPieceAt) pieceGap = pieceGap ? pieceGap * 0.8 + (now - lastPieceAt) * 0.2 : now - lastPieceAt
        lastPieceAt = now
        bytes += event.data.size
        queue.push(event.data)
        void pump()
      }
      recorder.onerror = event => fail(`MediaRecorder ${String((event as Event & { error?: unknown }).error ?? 'error')}`)
      recorder.start(sliceMs)
      if (options.tuning?.requestData) {
        const active = recorder
        requestTimer = win.setInterval(() => { try { if (active.state === 'recording') active.requestData() } catch { /* Next time. */ } }, sliceMs)
      }
      controlTimer = win.setInterval(control, CONTROL_MS)
      firstTimer = win.setTimeout(() => { if (!appended) fail('첫 조각이 오지 않음') }, FIRST_PIECE_MS)
      log(`MSE 시작 (${type}, 조각 ${sliceMs}ms, ${Math.round(bitrate / 1000)}kbps, 목표 지연 ${latency}s)`)
    } catch (error) {
      fail(`시작 ${String(error)}`)
    }
  }
  media.addEventListener('sourceopen', opened, { once: true })
  video.srcObject = null
  ;(video as HTMLVideoElement & { disableRemotePlayback?: boolean }).disableRemotePlayback = true
  video.src = url

  const source: MseSource = {
    type,
    get started() { return appended > 0 },
    isOwnSeek: () => performance.now() < ownSeekUntil,
    seekLive() {
      if (destroyed || !video.buffered.length) return
      jumpTo(edge() - latency)
    },
    measure() {
      const ranges = video.buffered
      const end = edge()
      return {
        type,
        pieces: appended,
        bytes,
        pieceGapMs: Math.round(pieceGap),
        buffered: ranges.length ? +(end - ranges.start(0)).toFixed(2) : 0,
        lag: ranges.length ? +(end - video.currentTime).toFixed(2) : 0,
        rate: video.playbackRate,
        stalls,
        jumps,
      }
    },
    destroy() {
      if (destroyed) return
      destroyed = true
      win.clearInterval(controlTimer)
      win.clearInterval(requestTimer)
      win.clearTimeout(firstTimer)
      media.removeEventListener('sourceopen', opened)
      video.removeEventListener('waiting', waiting)
      queue.length = 0
      if (recorder) {
        recorder.ondataavailable = null
        recorder.onerror = null
        try { if (recorder.state !== 'inactive') recorder.stop() } catch { /* Stopped. */ }
      }
      recorder = null
      try { if (media.readyState === 'open' && buffer && !buffer.updating) media.endOfStream() } catch { /* Closed. */ }
      buffer = null
      video.playbackRate = 1
      video.removeAttribute('src')
      video.load()
      URL.revokeObjectURL(url)
    },
  }
  return source
}
