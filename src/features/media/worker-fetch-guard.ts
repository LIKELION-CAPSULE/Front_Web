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

/** The URL a response ended at after any redirects; null for a response that carries none (a synthetic one). */
function finalUrl(response: Response, base: string) {
  return response.url ? requestUrl(response.url, base) : null
}

/** A refused response's body is never read: close it so the connection is not held. */
function refuse(response: Response, reason: string) {
  void response.body?.cancel().catch(() => undefined)
  return new TypeError(reason)
}

/**
 * Face detection (vision.worker.ts): everything as before — the app origin and the remote behavior models on
 * `storage.googleapis.com` (vision-models.ts) — except the usage statistics hosts. `fetch` follows redirects, so the
 * address a request ends up at is checked too: a response that came from a statistics host fails like a network error.
 * Redirects themselves stay allowed (the model bucket is not ours to pin); a request that reached the host before the
 * redirect was seen is what only `sameOriginFetch` (`redirect: 'error'`) prevents.
 */
export function blockTelemetryFetch(fetcher: typeof fetch, origin: string): typeof fetch {
  return async (input, init) => {
    const url = requestUrl(input, origin)
    if (url && BLOCKED_TELEMETRY_HOSTS.includes(url.hostname)) throw new TypeError('BLOCKED_TELEMETRY')
    const response = await fetcher(input, init)
    const final = finalUrl(response, origin)
    if (final && BLOCKED_TELEMETRY_HOSTS.includes(final.hostname)) throw refuse(response, 'BLOCKED_TELEMETRY')
    return response
  }
}

/**
 * The segmenter (segmenter.worker.ts) needs nothing but the app: on top of the telemetry block, only the app origin
 * (its runtime and model are self-hosted and never redirect). `fetch` follows redirects, so the request URL alone says
 * nothing: every request is sent with `redirect: 'error'` (a 3xx fails like a network error and nothing is requested
 * from where it points), and a response that still ends off the app origin is refused as well.
 */
export function sameOriginFetch(fetcher: typeof fetch, origin: string): typeof fetch {
  const guarded = blockTelemetryFetch(fetcher, origin)
  return async (input, init) => {
    const url = requestUrl(input, origin)
    if (!url) throw new TypeError('BLOCKED_REQUEST')
    if (url.origin !== origin) throw new TypeError('BLOCKED_OFF_ORIGIN')
    const response = await guarded(input, { ...init, redirect: 'error' })
    const final = finalUrl(response, origin)
    if (final && final.origin !== origin) throw refuse(response, 'BLOCKED_OFF_ORIGIN')
    return response
  }
}
