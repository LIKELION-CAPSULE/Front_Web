/**
 * 미니 모드(보기 전용)'s video source in Safari (docs/SAFARI_MINI_MODE.md): the canvas stream is encoded (MediaRecorder,
 * short pieces) and played back through Media Source Extensions with a long, finite timeline — not as a live stream
 * (`srcObject`). Real Safari, 2026-12-01: only such a video gets the PiP window's ⟲10 / ⟳10 buttons through to the
 * page (as the video seeking); a live stream ignores them.
 *
 * The picture stays near the live edge (a few hundred ms behind), what is far behind is removed from the buffer, and a
 * failure (no MSE, no format both sides take, an encoder or append error, no first piece in time) is reported once so
 * the caller can fall back to the live stream.
 */
export type MseSource = {
  /** The MIME type in use. */
  readonly type: string
  /** A first piece has been appended (the video can show a frame). */
  readonly started: boolean
  /** Seeks done by this source (keeping to the live edge): not the window's buttons. */
  isOwnSeek(): boolean
  /** Back to the live edge (after the window's button moved the video), marked as this source's own seek. */
  seekLive(): void
  /** Buffered seconds and pieces waiting (diagnostics, long-run checks). */
  measure(): { buffered: number; lag: number; queued: number; appended: number }
  /** Recorder, media source, object URL and the video's source: all let go. */
  destroy(): void
}

/** Recorder and MSE must both take the type (Safari: H.264 in MP4). */
export const MSE_TYPES = ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm'] as const
/** The timeline's length: long and finite (a live stream's is Infinity, and its ±10 buttons do nothing). */
export const MSE_DURATION = 24 * 60 * 60
/** One recorded piece (ms): shorter is less delay, more appends. */
export const MSE_PIECE_MS = 100
/** Behind the newest frame by more than this (s): jump to the live edge, to `MSE_LIVE_GAP` behind it. */
export const MSE_MAX_LAG = 0.6
export const MSE_LIVE_GAP = 0.12
/** Buffer kept (s): older than this behind the edge is removed, checked every `MSE_KEEP_MS`. */
export const MSE_KEEP_SECONDS = 12
const MSE_KEEP_MS = 250
/** No first piece in this long: give up (the caller falls back to the live stream). */
const FIRST_PIECE_MS = 4000
const BITRATE = 1_500_000

type MseWindow = Window & { MediaSource?: typeof MediaSource; ManagedMediaSource?: typeof MediaSource; MediaRecorder?: typeof MediaRecorder }

/** The type to use here, or null (no MSE, no MediaRecorder, or no type both take). */
export function mseType(win: MseWindow | undefined = typeof window === 'undefined' ? undefined : window): string | null {
  const Source = win?.MediaSource ?? win?.ManagedMediaSource
  const Recorder = win?.MediaRecorder
  if (!Source || !Recorder) return null
  try {
    return MSE_TYPES.find(type => Recorder.isTypeSupported(type) && Source.isTypeSupported(type)) ?? null
  } catch {
    return null
  }
}

export function startMseSource(video: HTMLVideoElement, stream: MediaStream, options: {
  log?: (line: string) => void
  /** Once, on any failure: the source has let go of everything; the caller puts the live stream back. */
  onFail: (reason: string) => void
  onStart?: () => void
}): MseSource | null {
  const log = options.log ?? (() => {})
  const win = (video.ownerDocument.defaultView ?? window) as MseWindow
  const type = mseType(win)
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
  let keepTimer = 0
  let firstTimer = 0
  let destroyed = false
  let appended = 0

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

  // Keep to the live edge, and drop what is far behind so memory does not grow over a long call.
  const keep = () => {
    if (destroyed || !buffer || !video.buffered.length) return
    const end = video.buffered.end(video.buffered.length - 1)
    if (end - video.currentTime > MSE_MAX_LAG || video.currentTime > end) {
      ownSeekUntil = performance.now() + 300
      video.currentTime = Math.max(0, end - MSE_LIVE_GAP)
    }
    // From 0, not from the first range: gaps can leave small old ranges in front.
    const start = video.buffered.start(0)
    if (!buffer.updating && end - start > MSE_KEEP_SECONDS + 2) {
      try { buffer.remove(0, end - MSE_KEEP_SECONDS) } catch { /* Next round. */ }
    }
  }

  const opened = () => {
    if (destroyed) return
    try {
      const added = media.addSourceBuffer(type)
      // Pieces in arrival order, whatever their own timestamps.
      added.mode = 'sequence'
      added.addEventListener('error', () => fail('SourceBuffer error'))
      buffer = added
      recorder = new Recorder(stream, { mimeType: type, videoBitsPerSecond: BITRATE })
      recorder.ondataavailable = event => { if (event.data.size) { queue.push(event.data); void pump() } }
      recorder.onerror = event => fail(`MediaRecorder ${String((event as Event & { error?: unknown }).error ?? 'error')}`)
      recorder.start(MSE_PIECE_MS)
      keepTimer = win.setInterval(keep, MSE_KEEP_MS)
      firstTimer = win.setTimeout(() => { if (!appended) fail('첫 조각이 오지 않음') }, FIRST_PIECE_MS)
      log(`MSE 시작 (${type})`)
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
      ownSeekUntil = performance.now() + 400
      video.currentTime = Math.max(0, video.buffered.end(video.buffered.length - 1) - MSE_LIVE_GAP)
    },
    measure() {
      const ranges = video.buffered
      const buffered = ranges.length ? ranges.end(ranges.length - 1) - ranges.start(0) : 0
      const lag = ranges.length ? ranges.end(ranges.length - 1) - video.currentTime : 0
      return { buffered: +buffered.toFixed(2), lag: +lag.toFixed(2), queued: queue.length, appended }
    },
    destroy() {
      if (destroyed) return
      destroyed = true
      win.clearInterval(keepTimer)
      win.clearTimeout(firstTimer)
      media.removeEventListener('sourceopen', opened)
      queue.length = 0
      if (recorder) {
        recorder.ondataavailable = null
        recorder.onerror = null
        try { if (recorder.state !== 'inactive') recorder.stop() } catch { /* Stopped. */ }
      }
      recorder = null
      try { if (media.readyState === 'open' && buffer && !buffer.updating) media.endOfStream() } catch { /* Closed. */ }
      buffer = null
      video.removeAttribute('src')
      video.load()
      URL.revokeObjectURL(url)
    },
  }
  return source
}
