import { internalHref, internalUrl } from '../../shared/lib/internal-path.ts'
import { TOUR_ORIGIN_KEY } from './tour-steps.ts'

/** The first step's address (home). */
export const TOUR_START_HREF = '/?tour=home-mates'

/**
 * Where a new account was headed when its tour started by itself (a link someone sent: an invite, a mate's page): the
 * tour's last 「메이트 만나러 가기」 goes there instead of home's mate list.
 */
const TOUR_NEXT_KEY = 'capsule-tour-next'

/** This account has seen the tour (finished or stopped it): it no longer starts by itself. */
export const tourSeenKey = (userId: number | string) => `capsule-tour-seen:v1:${userId}`

/** Remembers where the tour was opened (「그만보기」 returns there) and gives the first step's address. */
export function beginTour(origin: string, { next = false }: { next?: boolean } = {}): string {
  try {
    sessionStorage.setItem(TOUR_ORIGIN_KEY, origin)
    if (next) sessionStorage.setItem(TOUR_NEXT_KEY, origin)
    else sessionStorage.removeItem(TOUR_NEXT_KEY)
  } catch { /* 그만보기 then returns home. */ }
  return TOUR_START_HREF
}

/** Where 「그만보기」 goes: the screen the tour was opened from (home when unknown), without tour or account state. */
export function takeTourOrigin(): string {
  let origin = '/'
  try {
    origin = sessionStorage.getItem(TOUR_ORIGIN_KEY) || '/'
    sessionStorage.removeItem(TOUR_ORIGIN_KEY)
    sessionStorage.removeItem(TOUR_NEXT_KEY)
  } catch { /* Home. */ }
  return cleanPath(origin)
}

/**
 * Where the tour's last 「메이트 만나러 가기」 goes: the link a new account was headed to (its tour started by itself),
 * or null for home's mate list. Clears the origin too.
 */
export function takeTourNext(): string | null {
  let next: string | null = null
  try { next = sessionStorage.getItem(TOUR_NEXT_KEY) } catch { /* None. */ }
  takeTourOrigin()
  if (!next) return null
  const path = cleanPath(next)
  return path === '/' ? null : path
}

/** An app path without tour or account state; home for anything else (`internalUrl`). */
function cleanPath(path: string): string {
  try {
    const url = internalUrl(path)
    if (!url) return '/'
    url.searchParams.delete('tour')
    url.searchParams.delete('account')
    return internalHref(url)
  } catch {
    return '/'
  }
}

export function hasSeenTour(userId: number | string | undefined): boolean {
  if (userId === undefined) return false
  try { return localStorage.getItem(tourSeenKey(userId)) !== null } catch { return false }
}

/** The tour ended (finished or stopped): it does not start by itself for this account again. */
export function markTourSeen(userId: number | string | undefined) {
  if (userId === undefined) return
  try { localStorage.setItem(tourSeenKey(userId), new Date().toISOString()) } catch { /* Then it may show once more. */ }
}

/**
 * Where a brand-new account goes once its signup is done (user decision 2026-11-30): the tour's first step, the first
 * time — `destination` (home, or a link someone sent) is kept for 「그만보기」 and the tour's end — or straight to
 * `destination` once this account has seen the tour. Only the end of a signup calls this, so existing accounts never get
 * the tour by themselves; the footer's 「사용법 보기」 stays as it was.
 */
export function afterSignup(destination: string, userId: number | string | undefined): string {
  if (userId === undefined || hasSeenTour(userId)) return destination
  return beginTour(destination, { next: true })
}

/** After the tour closes on home, 「사용법 보기」 gets focus back (it is there once the screen has rendered). */
export function focusTourTrigger() {
  window.setTimeout(() => document.querySelector<HTMLElement>('.mate-tutorial-trigger')?.focus({ preventScroll: true }), 200)
}
