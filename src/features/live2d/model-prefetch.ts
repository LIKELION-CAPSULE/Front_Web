/**
 * Idle-time prefetch of Live2D (Cubism) model files, so picking another avatar waits less (AvatarDial: once the chosen
 * model is on screen, every other choice, nearest first — 1 after, 1 before, 2 after, …).
 *
 * Memory: nothing is created — no WebGL context, no Pixi texture, no model. The files are only downloaded and their
 * bodies dropped, so they sit in the browser's HTTP cache, where the real load (model3.json, moc, textures, physics)
 * finds them. Live models stay as before: at most two (one leaving, one loading/shown), textures unloaded with the last
 * user (live2d-stage.ts). At most `PREFETCH_MAX_MODELS` models per page session, one model at a time, one file at a time.
 *
 * Never in the way of the model the user is waiting for: `pauseModelPrefetch` (the picker's chosen model is loading)
 * stops the queue and aborts a download of another model (that model goes back to the front of the queue);
 * `prefetchModels` puts the new order first. Off on low-end devices and data saving (`canPrefetchModels`). Whether it
 * helps depends on the files being cacheable (an ETag or max-age from the server or CDN).
 */

export const PREFETCH_MAX_MODELS = 12
/** Neighbours on each side of the current choice (the default of `prefetchTargets`). */
export const PREFETCH_NEIGHBOURS = 1

type Connection = { saveData?: boolean; effectiveType?: string }
type NavigatorLike = { connection?: Connection; deviceMemory?: number; hardwareConcurrency?: number }

/** Prefetching is off when data is saved, on a slow (2g) link, or with little memory (< 4 GB) or few cores (< 4). */
export function canPrefetchModels(nav: NavigatorLike | null = typeof navigator === 'undefined' ? null : navigator as NavigatorLike): boolean {
  if (!nav) return false
  const connection = nav.connection
  if (connection?.saveData) return false
  if (connection?.effectiveType && /(^|-)2g$/.test(connection.effectiveType)) return false
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory < 4) return false
  if (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency < 4) return false
  return true
}

/** The model URLs of the choices `distance` steps either side of `index` (wrapping), without the current one or repeats. */
export function prefetchTargets(urls: readonly (string | null | undefined)[], index: number, distance = PREFETCH_NEIGHBOURS): string[] {
  const count = urls.length
  if (count < 2) return []
  const current = urls[((index % count) + count) % count]
  const result: string[] = []
  for (let step = 1; step <= distance; step++) {
    for (const offset of [step, -step]) {
      const url = urls[(((index + offset) % count) + count) % count]
      if (url && url !== current && !result.includes(url)) result.push(url)
    }
  }
  return result
}

type ModelSettings = { FileReferences?: { Moc?: string; Textures?: string[]; Physics?: string; Pose?: string; DisplayInfo?: string; Motions?: Record<string, { File?: string }[] | undefined> } }

/**
 * The files the model's first draw needs, as absolute URLs: the first idle motion too (the avatar picker's held start
 * plays it before the first draw, live2d-stage.ts); other motions and expressions load later, on use.
 */
export function modelFileUrls(settings: ModelSettings, modelJsonUrl: string): string[] {
  const references = settings?.FileReferences ?? {}
  const idle = Array.isArray(references.Motions?.Idle) ? references.Motions.Idle[0]?.File : undefined
  const files = [references.Moc, ...(Array.isArray(references.Textures) ? references.Textures : []), references.Physics, references.Pose, references.DisplayInfo, idle]
  const urls: string[] = []
  for (const file of files) {
    if (typeof file !== 'string' || !file) continue
    try {
      const url = new URL(file, new URL(modelJsonUrl, typeof location === 'undefined' ? 'http://localhost/' : location.href)).href
      if (!urls.includes(url)) urls.push(url)
    } catch { /* A malformed reference: skipped (the real load reports it). */ }
  }
  return urls
}

/** Models fully fetched (or that failed: not tried again this session). */
const done = new Set<string>()
/** Models waiting, in order. */
let pending: string[] = []
let running: { url: string; controller: AbortController } | null = null
let paused = false

async function download(url: string, signal: AbortSignal) {
  const response = await fetch(url, { credentials: 'omit', signal })
  // The body must be read for the cache to keep it; the bytes are dropped at once.
  if (response.ok) await response.arrayBuffer()
  return response
}

async function prefetchModel(modelJsonUrl: string, signal: AbortSignal) {
  const response = await fetch(modelJsonUrl, { credentials: 'omit', signal })
  if (!response.ok) return
  const settings = await response.json() as ModelSettings
  for (const url of modelFileUrls(settings, modelJsonUrl)) {
    if (signal.aborted) return
    await download(url, signal).catch(() => undefined)
  }
}

function pump() {
  if (paused || running || !pending.length) return
  const url = pending.shift()!
  const controller = new AbortController()
  const job = { url, controller }
  running = job
  void prefetchModel(url, controller.signal).catch(() => undefined).then(() => {
    if (running !== job) return // Aborted by a pause or a cancel (already back in line, or dropped).
    running = null
    done.add(url)
    pump()
  })
}

/**
 * Queues these models in this order, ahead of what was waiting (each model once per session, `PREFETCH_MAX_MODELS` in
 * all); one after another, one file at a time.
 */
export function prefetchModels(urls: readonly string[]) {
  const order: string[] = []
  for (const url of [...urls, ...pending]) {
    if (url && !done.has(url) && running?.url !== url && !order.includes(url)) order.push(url)
  }
  pending = order.slice(0, Math.max(0, PREFETCH_MAX_MODELS - done.size - (running ? 1 : 0)))
  pump()
}

/** This model was just loaded for real (its files are in the cache): never prefetched again this session. */
export function markModelFetched(url: string) {
  done.add(url)
  pending = pending.filter(other => other !== url)
}

/**
 * The user is waiting for `wanted` (the picker's chosen model): start nothing new, and abort a download of any other
 * model (it goes back to the front of the line). A download of `wanted` itself carries on — the real load shares it.
 */
export function pauseModelPrefetch(wanted?: string | null) {
  paused = true
  if (running && running.url !== wanted) {
    const { url, controller } = running
    running = null
    controller.abort()
    pending = [url, ...pending.filter(other => other !== url)]
  }
}

/** The wait is over: the queue goes on. */
export function resumeModelPrefetch() {
  paused = false
  pump()
}

/** Stops what is still queued or downloading (the picker is gone). Models already fetched stay counted. */
export function cancelModelPrefetch() {
  running?.controller.abort()
  running = null
  pending = []
  paused = false
}

/** Tests: forget what was fetched. */
export function resetModelPrefetch() {
  cancelModelPrefetch()
  done.clear()
}

/** Runs `task` when the browser is idle (or after a short wait where idle callbacks are missing); returns a cancel. */
export function whenIdle(task: () => void, timeout = 2000): () => void {
  const idle = (globalThis as { requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void })
  if (typeof idle.requestIdleCallback === 'function') {
    const id = idle.requestIdleCallback(task, { timeout })
    return () => idle.cancelIdleCallback?.(id)
  }
  const timer = setTimeout(task, 600)
  return () => clearTimeout(timer)
}
