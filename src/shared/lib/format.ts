import { internalHref, internalUrl } from './internal-path.ts'

export const number = (value: number) => value.toLocaleString('ko-KR')

export function duration(seconds: number) {
  const minutes = Math.floor(Math.max(0, seconds) / 60)
  return minutes >= 60
    ? `${Math.floor(minutes / 60)}시간${minutes % 60 ? ` ${minutes % 60}분` : ''}`
    : `${minutes}분`
}

export function measuredDuration(seconds: number) {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
  return safe < 60 ? `${Math.round(safe * 10) / 10}초` : duration(safe)
}

export function clock(seconds: number) {
  const safe = Math.max(0, Math.floor(seconds))
  return [Math.floor(safe / 3600), Math.floor(safe / 60) % 60, safe % 60]
    .map((v) => String(v).padStart(2, '0'))
    .join(':')
}

/** One formatter for every day key: building an Intl.DateTimeFormat per call cost ~0.2 ms (a year's board makes thousands). */
const SEOUL_DAY = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function dayKey(timestamp = Date.now()) {
  return SEOUL_DAY.format(timestamp)
}

/**
 * The hour (Seoul time) the service's day begins — the server's day for 16 today's time, the under-19 daily limit,
 * attendance (52 · 53) and the attendance part's expiry, the affinity daily limit, the beta review once a day and 38.
 * 2026-12-01 (PM · backend): 05:00 → 00:00, so a day is the Seoul calendar date. Change it here only.
 */
export const DAY_START_HOUR = 0
/** `DAY_START_HOUR` in ms: a timestamp moved back by it falls on its service day's calendar date. */
export const DAY_START_MS = DAY_START_HOUR * 60 * 60 * 1000

/** The service day (`YYYY-MM-DD`, Seoul) of a timestamp: the day that began at the last `DAY_START_HOUR`. */
export function businessDay(timestamp = Date.now()) {
  return dayKey(timestamp - DAY_START_MS)
}

export function dateLabel(timestamp: number, withTime = false) {
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: '2-digit',
    day: '2-digit',
    ...(withTime ? ({ hour: '2-digit', minute: '2-digit', hour12: false } as const) : {}),
  }).format(timestamp)
}

/** Screens that are never a place to return to after signing in: the API, the sign-in screens, the OAuth callback. */
const AUTH_ONLY_PATH = /^\/(?:api|login|oauth)(?:\/|$)/i

/** Where to return after signing in: an app path (`internalUrl`, normalised), else `fallback`. */
export function safeReturnPath(value: string | null, fallback = '/credits') {
  const url = internalUrl(value)
  return url && !AUTH_ONLY_PATH.test(url.pathname) ? internalHref(url) : fallback
}
