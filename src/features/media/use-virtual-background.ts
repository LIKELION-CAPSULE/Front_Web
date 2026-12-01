import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react'
import { CAMERA_BACKGROUND_IMAGES, type CameraBackgroundId } from './camera-backgrounds'
import { SegmentationClient } from './segmentation-client'
import { FrameBudget, frameDue, frameSize, VIRTUAL_BACKGROUND_FRAME_MS, VIRTUAL_BACKGROUND_STUCK_MS } from './virtual-background-budget'

/** Blur of the background, relative to the frame width (≈10 px at 448 px). */
const BLUR_RATIO = 1 / 44
/** Softens the mask edge so hair and shoulders do not look cut out. */
const FEATHER_RATIO = 1 / 200

const images = new Map<string, Promise<HTMLImageElement>>()
function loadImage(src: string) {
  let image = images.get(src)
  if (!image) {
    const element = new Image()
    element.decoding = 'async'
    element.src = src
    image = element.decode().then(() => element)
    image.catch(() => images.delete(src))
    images.set(src, image)
  }
  return image
}

function drawCover(context: CanvasRenderingContext2D, image: HTMLImageElement, width: number, height: number) {
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight)
  const drawWidth = image.naturalWidth * scale, drawHeight = image.naturalHeight * scale
  context.drawImage(image, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight)
}

type Layers = { output: CanvasRenderingContext2D; person: CanvasRenderingContext2D; small: CanvasRenderingContext2D; filter: boolean }

/** Without canvas `filter` (older Safari), blur by drawing the frame tiny and scaling it back up. */
function drawBlurred({ output, small, filter }: Layers, frame: ImageBitmap, width: number, height: number) {
  // The sharp frame underneath keeps the blurred layer's soft borders from fading to transparent.
  output.drawImage(frame, 0, 0, width, height)
  if (filter) {
    output.filter = `blur(${Math.max(4, Math.round(width * BLUR_RATIO))}px)`
    output.drawImage(frame, 0, 0, width, height)
    output.filter = 'none'
    return
  }
  const tinyWidth = Math.max(8, Math.round(width / 12)), tinyHeight = Math.max(6, Math.round(height / 12))
  if (small.canvas.width !== tinyWidth || small.canvas.height !== tinyHeight) Object.assign(small.canvas, { width: tinyWidth, height: tinyHeight })
  small.imageSmoothingQuality = 'high'
  small.drawImage(frame, 0, 0, tinyWidth, tinyHeight)
  output.imageSmoothingQuality = 'high'
  output.drawImage(small.canvas, 0, 0, width, height)
}

/** Background first, then the person cut out with a feathered mask on top. */
function composite(layers: Layers, frame: ImageBitmap, mask: ImageBitmap, image: HTMLImageElement | null) {
  const { output, person, filter } = layers
  const { width, height } = frame
  for (const canvas of [output.canvas, person.canvas]) {
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height })
  }
  if (image) drawCover(output, image, width, height)
  else drawBlurred(layers, frame, width, height)
  person.globalCompositeOperation = 'copy'
  if (filter) person.filter = `blur(${Math.max(1, width * FEATHER_RATIO)}px)`
  person.drawImage(mask, 0, 0, width, height)
  if (filter) person.filter = 'none'
  person.globalCompositeOperation = 'source-in'
  person.drawImage(frame, 0, 0)
  person.globalCompositeOperation = 'source-over'
  output.drawImage(person.canvas, 0, 0)
}

export type VirtualBackgroundState = 'off' | 'preparing' | 'on'

/**
 * Draws the camera with a virtual background onto `canvasRef` while a background is chosen and the stream runs. The
 * <video> it reads stays the source; the shared stream's tracks are never stopped here, and face detection keeps
 * reading the original frames through its own hidden video (MediaProvider).
 *
 * Paced for a laptop that also runs the mate's Live2D: small frames, one in flight, at most 15 a second, nothing while
 * the page is hidden; segmentation runs in a Worker. Any failure — the worker or model does not load, a crash, a stuck
 * frame, or round trips too slow for long (FrameBudget) — stops it and calls `onFallback` once.
 */
export function useVirtualBackground({ videoRef, canvasRef, stream, background, onFallback }: {
  videoRef: RefObject<HTMLVideoElement | null>
  canvasRef: RefObject<HTMLCanvasElement | null>
  stream: MediaStream | null
  background: CameraBackgroundId
  onFallback: () => void
}): VirtualBackgroundState {
  // Ready state of the running activation only (see the cleanup below): one per stream activation, kept warm across background swaps.
  const [state, setState] = useState<{ key: string; value: Exclude<VirtualBackgroundState, 'off'> } | null>(null)
  const enabled = Boolean(stream && background !== 'none')
  const activationKey = enabled ? stream!.id : ''
  const fallback = useEffectEvent(onFallback)
  const imageStateRef = useRef<{ src: string | null | undefined; image: HTMLImageElement | null }>({
    src: CAMERA_BACKGROUND_IMAGES[background],
    image: null,
  })
  const clientRef = useRef<SegmentationClient | null>(null)

  // Swap background images without tearing down the 14 MB MediaPipe ImageSegmenter worker.
  useEffect(() => {
    const src = CAMERA_BACKGROUND_IMAGES[background]
    imageStateRef.current = { src, image: null }
    if (!enabled || !src) return
    let active = true
    void loadImage(src).then(
      (loaded) => { if (active && imageStateRef.current.src === src) imageStateRef.current = { src, image: loaded } },
      () => { if (active) clientRef.current?.fail() },
    )
    return () => { active = false }
  }, [background, enabled])

  useEffect(() => {
    const video = videoRef.current, canvas = canvasRef.current
    if (!stream || !enabled || !video || !canvas) return
    const output = canvas.getContext('2d', { alpha: false })
    const person = document.createElement('canvas').getContext('2d')
    const small = document.createElement('canvas').getContext('2d')
    if (!output || !person || !small) { queueMicrotask(fallback); return }
    const layers: Layers = { output, person, small, filter: 'filter' in output }
    let active = true, busy = false, lastAt = -Infinity, sentAt = 0, timer = 0, shown = false
    const budget = new FrameBudget()
    const client = new SegmentationClient(new URL(import.meta.env.BASE_URL, location.href).href, {
      onStatus: (status) => { if (status === 'ready' && active) schedule() },
      onError: () => { if (!active) return; active = false; clearTimeout(timer); fallback() },
    })
    clientRef.current = client
    const visible = () => document.visibilityState === 'visible'
    function schedule() {
      clearTimeout(timer)
      if (active && visible()) timer = window.setTimeout(tick, VIRTUAL_BACKGROUND_FRAME_MS / 2)
    }
    function tick() {
      if (!active) return
      schedule()
      const now = performance.now()
      if (busy && now - sentAt > VIRTUAL_BACKGROUND_STUCK_MS) { client.fail(); return }
      if (client.getStatus() !== 'ready' || !frameDue({ now, lastAt, busy, visible: visible() })) return
      const { src: imageSrc, image } = imageStateRef.current
      if (video!.readyState < 2 || (imageSrc && !image)) return
      const size = frameSize(video!.videoWidth, video!.videoHeight)
      if (!size) return
      busy = true
      lastAt = sentAt = now
      void createImageBitmap(video!, { resizeWidth: size.width, resizeHeight: size.height, resizeQuality: 'low' })
        .then((frame) => client.segment(frame))
        .then((result) => {
          if (!result) return
          if (active) {
            const current = imageStateRef.current
            if (!current.src || current.image) {
              composite(layers, result.frame, result.mask, current.image)
              if (!shown) { shown = true; setState({ key: activationKey, value: 'on' }) }
            }
          }
          result.frame.close()
          result.mask.close()
          if (active && budget.record(performance.now() - sentAt)) client.fail()
        })
        .catch(() => { /* A dropped frame is retried on the next tick. */ })
        .finally(() => { busy = false })
    }
    // A hidden tab takes no frames; coming back resumes right away.
    const onVisibility = () => { if (visible()) schedule(); else clearTimeout(timer) }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      active = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      if (clientRef.current === client) clientRef.current = null
      client.close()
      // This activation's 「on」 ends with it: choosing 없음 and then a background again (same stream)
      // starts over at 「preparing」 on its new canvas, instead of reusing the old ready state over a blank canvas.
      setState(null)
    }
  }, [stream, enabled, activationKey, videoRef, canvasRef])

  if (!activationKey) return 'off'
  return state?.key === activationKey ? state.value : 'preparing'
}
