/**
 * A `fetch` that only reaches the app's own origin. The MediaPipe task runtime posts usage statistics (task type and
 * timings, no frames) to `odml.pa.googleapis.com` on its own; the segmenter worker installs this so it talks to nothing
 * but the app (its runtime and model are self-hosted). Other requests fail like a network error, which MediaPipe's
 * logger treats as "logging off".
 */
export function sameOriginFetch(fetcher: typeof fetch, origin: string): typeof fetch {
  return (input, init) => {
    let url: URL
    try {
      url = new URL(input instanceof Request ? input.url : String(input), origin)
    } catch {
      return Promise.reject(new TypeError('BLOCKED_REQUEST'))
    }
    if (url.origin !== origin) return Promise.reject(new TypeError('BLOCKED_OFF_ORIGIN'))
    return fetcher(input, init)
  }
}
