/*
 * Network guards for the camera workers (vision.worker.ts, segmenter.worker.ts). The MediaPipe task runtime posts usage
 * statistics (task type and timings, no frames) to `https://odml.pa.googleapis.com/v1/log` on its own, through `fetch`
 * (`@mediapipe/tasks-vision` 1.2.0: a 60 s timer and on close). It has no other way out: its wasm glue's
 * XMLHttpRequest only reads files from URLs the app passes, `importScripts` loads the self-hosted runtime, and there is
 * no `sendBeacon` in a worker. A refused request fails like a network error, which the runtime's logger treats as
 * "logging off" (it stops its timer); detection is unaffected.
 */

/** Hosts no camera worker may reach: MediaPipe's usage statistics. */
export const BLOCKED_TELEMETRY_HOSTS: readonly string[] = ['odml.pa.googleapis.com']

function requestUrl(input: RequestInfo | URL, base: string) {
  try {
    return new URL(input instanceof Request ? input.url : String(input), base)
  } catch {
    return null
  }
}

/**
 * Face detection (vision.worker.ts): everything as before — the app origin and the remote behavior models on
 * `storage.googleapis.com` (vision-models.ts) — except the usage statistics hosts.
 */
export function blockTelemetryFetch(fetcher: typeof fetch, origin: string): typeof fetch {
  return (input, init) => {
    const url = requestUrl(input, origin)
    if (url && BLOCKED_TELEMETRY_HOSTS.includes(url.hostname)) return Promise.reject(new TypeError('BLOCKED_TELEMETRY'))
    return fetcher(input, init)
  }
}

/**
 * The segmenter (segmenter.worker.ts) needs nothing but the app: on top of the telemetry block, only the app origin
 * (its runtime and model are self-hosted).
 */
export function sameOriginFetch(fetcher: typeof fetch, origin: string): typeof fetch {
  const guarded = blockTelemetryFetch(fetcher, origin)
  return (input, init) => {
    const url = requestUrl(input, origin)
    if (!url) return Promise.reject(new TypeError('BLOCKED_REQUEST'))
    if (url.origin !== origin) return Promise.reject(new TypeError('BLOCKED_OFF_ORIGIN'))
    return guarded(input, init)
  }
}
