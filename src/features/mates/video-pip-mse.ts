/**
 * 미니 모드(보기 전용) diagnostics, variant `d` (development only, `?safariPip=debug,d`): the canvas stream is encoded
 * (MediaRecorder) and played back through Media Source Extensions instead of `srcObject = stream`. The video then has a
 * finite, seekable timeline, the way an ordinary video does — to learn whether Safari's PiP ⟲10 / ⟳10 buttons reach
 * the page only for such a video. The picture runs about half a second behind; the video is kept at the live edge.
 */
export type MseSource = {
  /** The MIME type in use, or why none could be. */
  readonly type: string
  /** Seeks done by this source (keeping to the live edge): the caller must not read them as the window's buttons. */
  isOwnSeek(): boolean
  /** Back to the live edge (after the window's button moved the video), marked as this source's own seek. */
  seekLive(): void
  destroy(): void
}

const CANDIDATES = ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm']
/** The timeline's length: long and finite (a stream's is Infinity). */
const DURATION = 24 * 60 * 60

export function startMseSource(video: HTMLVideoElement, stream: MediaStream, log: (line: string) => void): MseSource | null {
  const win = (video.ownerDocument.defaultView ?? window) as Window & { MediaSource?: typeof MediaSource; ManagedMediaSource?: typeof MediaSource }
  const Source = win.MediaSource ?? win.ManagedMediaSource
  if (!Source || typeof MediaRecorder !== 'function') { log('d: MediaSource 또는 MediaRecorder 없음'); return null }
  const type = CANDIDATES.find(item => MediaRecorder.isTypeSupported(item) && Source.isTypeSupported(item))
  if (!type) { log('d: 녹화·재생 둘 다 되는 형식 없음'); return null }
  const media = new Source()
  const url = URL.createObjectURL(media)
  let recorder: MediaRecorder | null = null
  let buffer: SourceBuffer | null = null
  const queue: Blob[] = []
  let pumping = false
  let ownSeekUntil = 0
  let timer = 0
  let destroyed = false
  let appended = 0

  const pump = async () => {
    if (pumping || !buffer || destroyed) return
    pumping = true
    try {
      while (queue.length && buffer && !destroyed) {
        if (buffer.updating) await new Promise(resolve => buffer!.addEventListener('updateend', resolve, { once: true }))
        const data = await queue.shift()!.arrayBuffer()
        if (destroyed || !buffer) break
        buffer.appendBuffer(data)
        appended++
        if (appended === 1) {
          await new Promise(resolve => buffer!.addEventListener('updateend', resolve, { once: true }))
          try { media.duration = DURATION; log(`d: 첫 조각 붙임, duration=${media.duration}`) } catch (error) { log(`d: duration 설정 실패 ${String(error)}`) }
          void video.play().catch(() => {})
        }
      }
    } catch (error) {
      log(`d: appendBuffer 실패 ${String(error)}`)
    } finally {
      pumping = false
    }
  }

  // Keep to the live edge (and drop what is far behind), as a stream would be.
  const keepLive = () => {
    if (!buffer || buffer.updating || !video.buffered.length) return
    const end = video.buffered.end(video.buffered.length - 1)
    if (end - video.currentTime > 1.5 || video.currentTime > end) {
      ownSeekUntil = performance.now() + 300
      video.currentTime = Math.max(0, end - 0.25)
    }
    const start = video.buffered.start(0)
    if (end - start > 60) { try { buffer.remove(start, end - 30) } catch { /* Next time. */ } }
  }

  media.addEventListener('sourceopen', () => {
    if (destroyed) return
    try {
      const added = media.addSourceBuffer(type)
      added.mode = 'sequence'
      buffer = added
      recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 2_000_000 })
      recorder.ondataavailable = event => { if (event.data.size) { queue.push(event.data); void pump() } }
      recorder.onerror = event => log(`d: MediaRecorder 오류 ${String((event as Event & { error?: unknown }).error)}`)
      recorder.start(200)
      timer = win.setInterval(keepLive, 500)
      log(`d: MSE 시작 (${type}, ${Source === win.MediaSource ? 'MediaSource' : 'ManagedMediaSource'})`)
    } catch (error) {
      log(`d: 시작 실패 ${String(error)}`)
    }
  }, { once: true })
  video.srcObject = null
  ;(video as HTMLVideoElement & { disableRemotePlayback?: boolean }).disableRemotePlayback = true
  video.src = url

  return {
    type,
    isOwnSeek: () => performance.now() < ownSeekUntil,
    seekLive() {
      if (destroyed || !video.buffered.length) return
      ownSeekUntil = performance.now() + 500
      video.currentTime = Math.max(0, video.buffered.end(video.buffered.length - 1) - 0.25)
    },
    destroy() {
      if (destroyed) return
      destroyed = true
      win.clearInterval(timer)
      try { if (recorder && recorder.state !== 'inactive') recorder.stop() } catch { /* Stopped. */ }
      try { if (media.readyState === 'open') media.endOfStream() } catch { /* Closed. */ }
      video.removeAttribute('src')
      video.load()
      URL.revokeObjectURL(url)
    },
  }
}
