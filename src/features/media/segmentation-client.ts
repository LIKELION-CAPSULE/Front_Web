import type { SegmenterMessage, SegmenterRequest } from './types'
import { VIRTUAL_BACKGROUND_STARTUP_MS } from './virtual-background-budget.ts'

export type SegmentationStatus = 'loading' | 'ready' | 'closed'
export type Segmentation = { frame: ImageBitmap; mask: ImageBitmap }

/**
 * One person-segmentation worker for the 「나」 tile's virtual background. Created when a background is on and the
 * camera runs, closed when either stops. Frames are transferred to the local worker and back; nothing goes to a server.
 * Any failure (no worker, no WebGL, model load error, a crashed worker) closes it and calls `onError` once.
 */
export class SegmentationClient {
  private worker: Worker | null = null
  private status: SegmentationStatus = 'loading'
  private pending = new Map<number, (result: Segmentation | null) => void>()
  private nextId = 0
  private startupTimeout = 0
  private readonly onStatus: (status: SegmentationStatus) => void
  private readonly onError: () => void

  constructor(baseUrl: string, { onStatus, onError }: { onStatus: (status: SegmentationStatus) => void; onError: () => void }) {
    this.onStatus = onStatus
    this.onError = onError
    try {
      const worker = new Worker(new URL('./segmenter.worker.ts', import.meta.url), { type: 'module' })
      this.worker = worker
      this.startupTimeout = window.setTimeout(this.fail, VIRTUAL_BACKGROUND_STARTUP_MS)
      worker.onmessage = (event: MessageEvent<SegmenterMessage>) => this.receive(worker, event.data)
      worker.onerror = worker.onmessageerror = () => { if (this.worker === worker) this.fail() }
      worker.postMessage({ type: 'init', baseUrl } satisfies SegmenterRequest)
    } catch {
      this.worker = null
      queueMicrotask(this.fail)
    }
  }

  getStatus = () => this.status

  private setStatus(status: SegmentationStatus) {
    if (this.status === status) return
    this.status = status
    this.onStatus(status)
  }

  private receive(worker: Worker, message: SegmenterMessage) {
    if (this.worker !== worker) {
      // A closed worker can still deliver a late frame.
      if (message.type === 'result') { message.frame.close(); message.mask?.close() }
      return
    }
    if (message.type === 'status') {
      clearTimeout(this.startupTimeout)
      if (message.value === 'error') this.fail()
      else this.setStatus('ready')
      return
    }
    const resolve = this.pending.get(message.id)
    this.pending.delete(message.id)
    if (resolve && message.mask) resolve({ frame: message.frame, mask: message.mask })
    else {
      message.frame.close()
      message.mask?.close()
      resolve?.(null)
    }
  }

  private settlePending() {
    this.pending.forEach((resolve) => resolve(null))
    this.pending.clear()
  }

  /** Stops the worker and reports the failure (once; a closed client never reports). */
  fail = () => {
    if (this.status === 'closed') return
    this.worker?.terminate()
    this.worker = null
    clearTimeout(this.startupTimeout)
    this.settlePending()
    this.setStatus('closed')
    this.onError()
  }

  /** Takes ownership of the frame; the caller must close both bitmaps of a non-null result. */
  segment(frame: ImageBitmap): Promise<Segmentation | null> {
    if (!this.worker || this.status !== 'ready') {
      frame.close()
      return Promise.resolve(null)
    }
    const id = this.nextId++
    const worker = this.worker
    return new Promise((resolve) => {
      this.pending.set(id, resolve)
      worker.postMessage({ type: 'frame', id, frame } satisfies SegmenterRequest, [frame])
    })
  }

  close() {
    const worker = this.worker
    this.worker = null
    clearTimeout(this.startupTimeout)
    this.settlePending()
    this.status = 'closed'
    if (!worker) return
    // Let the worker close() the segmenter before it exits; terminate in case it is stuck.
    worker.postMessage({ type: 'close' } satisfies SegmenterRequest)
    window.setTimeout(() => worker.terminate(), 1000)
  }
}
