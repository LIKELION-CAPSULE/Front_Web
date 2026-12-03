import { internalHref, internalUrl } from './internal-path.ts'

export const number = (value: number) => value.toLocaleString('ko-KR')

/**
 * A connection time down to the second (user decision 2026-12-01, so a day's lines add up to its total by eye):
 * 174 → 「2분 54초」, 540 → 「9분」, 3930 → 「1시간 5분 30초」. A unit that is 0 is left out (3600 → 「1시간」);
 * nothing at all reads 「0분」. Whole seconds, cut down (the call timer's own count). Connection times only: a target
 * or reference time (the affinity roadmap's 「약 5시간」, the next stage's 「N분」) stays `durationInMinutes`.
 */
export function duration(seconds: number) {
  const total = Math.floor(Number.isFinite(seconds) ? Math.max(0, seconds) : 0)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor(total / 60) % 60
  const rest = total % 60
  const parts = [hours && `${hours}시간`, minutes && `${minutes}분`, rest && `${rest}초`].filter(Boolean)
  return parts.length ? parts.join(' ') : '0분'
}

/** The same without seconds, for target and reference times (what `duration` was before 2026-12-01). */
export function durationInMinutes(seconds: number) {
  const minutes = Math.floor(Math.max(0, seconds) / 60)
  return minutes >= 60
    ? `${Math.floor(minutes / 60)}시간${minutes % 60 ? ` ${minutes % 60}분` : ''}`
    : `${minutes}분`
}

/**
 * A length of time as number and unit pairs, for a figure drawn large with a smaller unit (the connection record):
 * under a minute 「N초」, under an hour 「N분」, from an hour 「N시간 N분」 (no 「0분」 after the hours). Seconds are dropped
 * from a minute on.
 */
export function durationParts(seconds: number): { value: string; unit: string }[] {
  const total = Math.floor(Number.isFinite(seconds) ? Math.max(0, seconds) : 0)
  if (total < 60) return [{ value: String(total), unit: '초' }]
  const minutes = Math.floor(total / 60)
  if (minutes < 60) return [{ value: String(minutes), unit: '분' }]
  const parts = [{ value: String(Math.floor(minutes / 60)), unit: '시간' }]
  if (minutes % 60) parts.push({ value: String(minutes % 60), unit: '분' })
  return parts
}

/** `durationParts` as one string: 「52분」, 「1시간 12분」, 「40초」. */
export function durationText(seconds: number) {
  return durationParts(seconds).map(({ value, unit }) => `${value}${unit}`).join(' ')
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

/** The next 00:00 in Seoul after `now` (the daily chat cap, #372, opens again then). Seoul has no daylight saving. */
export function nextSeoulMidnight(now = Date.now()): number {
  const offset = 9 * 3_600_000, day = 86_400_000
  return Math.floor((now + offset) / day) * day + day - offset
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
