/// <reference lib="webworker" />
import { FilesetResolver, ImageSegmenter } from '@mediapipe/tasks-vision'
import { sameOriginFetch } from './worker-fetch-guard'
import type { SegmenterMessage, SegmenterRequest } from './types'

/**
 * Person segmentation for the 「나」 tile's virtual background (MediaPipe Selfie Segmenter, self-hosted). Frames come in
 * as ImageBitmaps from the page and go back with their mask; nothing is sent anywhere else.
 */
const scope = self as unknown as DedicatedWorkerGlobalScope
// Nothing leaves the app from here, not even MediaPipe's usage statistics.
scope.fetch = sameOriginFetch(scope.fetch.bind(scope), scope.location.origin)
let segmenter: ImageSegmenter | undefined
let lastAt = 0
let pixels = new Uint8ClampedArray(0)
function send(message: SegmenterMessage, transfer: Transferable[] = []) { scope.postMessage(message, transfer) }

async function initialize(baseUrl: string) {
  // MediaPipe's image upload needs WebGL even when TFLite inference uses the CPU.
  const probe = new OffscreenCanvas(1, 1)
  const graphics = probe.getContext('webgl2') ?? probe.getContext('webgl')
  if (!graphics) throw new Error('WEBGL_REQUIRED')
  graphics.getExtension('WEBGL_lose_context')?.loseContext()
  const files = await FilesetResolver.forVisionTasks(`${baseUrl}runtime/mediapipe`, true)
  const options = { runningMode: 'VIDEO' as const, outputConfidenceMasks: true, outputCategoryMask: false, canvas: new OffscreenCanvas(1, 1) }
  const modelAssetPath = `${baseUrl}models/selfie_segmenter.tflite`
  try {
    segmenter = await ImageSegmenter.createFromOptions(files, { ...options, baseOptions: { modelAssetPath, delegate: 'GPU' } })
  } catch {
    // Same as vision.worker.ts: a failed GPU graph consumed the loader's global factory, so reload it under a distinct URL.
    segmenter = await ImageSegmenter.createFromOptions({ ...files, wasmLoaderPath: `${files.wasmLoaderPath}?delegate=cpu` }, {
      ...options, canvas: new OffscreenCanvas(1, 1), baseOptions: { modelAssetPath, delegate: 'CPU' },
    })
  }
  send({ type: 'status', value: 'ready' })
}

async function segment(id: number, frame: ImageBitmap) {
  let mask: ImageBitmap | null = null
  try {
    if (segmenter) {
      // VIDEO mode rejects timestamps that do not increase.
      lastAt = Math.max(lastAt + 1, performance.now())
      const result = segmenter.segmentForVideo(frame, lastAt)
      try {
        // selfie_segmenter has a single output: the probability that each pixel is the person, as alpha.
        const confidence = result.confidenceMasks?.[0]
        if (confidence) {
          const values = confidence.getAsFloat32Array()
          if (pixels.length !== values.length * 4) pixels = new Uint8ClampedArray(values.length * 4)
          for (let index = 0; index < values.length; index++) pixels[index * 4 + 3] = values[index]! * 255
          mask = await createImageBitmap(new ImageData(pixels, confidence.width, confidence.height))
        }
      } finally { result.close() }
    }
    send({ type: 'result', id, frame, mask }, mask ? [frame, mask] : [frame])
  } catch (error) {
    frame.close()
    mask?.close()
    throw error
  }
}

scope.onmessage = (event: MessageEvent<SegmenterRequest>) => {
  const message = event.data
  if (message.type === 'close') {
    segmenter?.close()
    segmenter = undefined
    scope.close()
    return
  }
  const task = message.type === 'init' ? initialize(message.baseUrl) : segment(message.id, message.frame)
  void task.catch((error: unknown) => {
    console.error('Camera background segmentation failed', error)
    send({ type: 'status', value: 'error' })
  })
}
