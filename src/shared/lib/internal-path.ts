const BASE = 'https://capsule.invalid'
/** One `/` and then anything but another `/` or `\` (`//host`, `/\host` leave the site). */
const SINGLE_SLASH = /^\/(?![/\\])/
/** Control characters (U+0000–U+001F, U+007F) and backslashes. */
// eslint-disable-next-line no-control-regex -- refusing control characters is the point.
const UNSAFE_CHARACTER = /[\u0000-\u001f\u007f\\]/

/**
 * A path inside this app (`/…`), parsed, or null. Notification links' rule (`inAppLink`) — the value must stay on this
 * origin once parsed and the normalised path is checked again (`/.//host`, `/%2e%2e//host` normalise into `//host`) —
 * and control characters or backslashes anywhere are refused.
 */
export function internalUrl(value: unknown): URL | null {
  if (typeof value !== 'string' || !SINGLE_SLASH.test(value) || UNSAFE_CHARACTER.test(value)) return null
  try {
    const url = new URL(value, BASE)
    return url.origin === BASE && SINGLE_SLASH.test(url.pathname) ? url : null
  } catch {
    return null
  }
}

/** The app-relative address of an `internalUrl` result: path, query and hash. */
export const internalHref = (url: URL) => `${url.pathname}${url.search}${url.hash}`
