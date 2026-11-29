import type { KakaoSignupTicket } from './kakao-signup-contract.ts'

/** The consent screen, inside the login layout (채린's stage stays on the left). */
export const KAKAO_TERMS_PATH = '/login/kakao-terms'

/** Paths drawn by the login layout (LoginVariantLayout): the welcome / email screens and the Kakao consent panel. */
export function isLoginLayoutPath(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, '') || '/'
  return path === '/login' || path === KAKAO_TERMS_PATH
}

// ── The sign-up ticket between the callback and the consent screen ──

type TicketStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
type StorageAccess = () => TicketStorage
const tabStorage: StorageAccess = () => sessionStorage
const KEY = 'capsule-kakao-signup'

/** `next`: where the person was headed before Kakao (already through `safeReturnPath` when used). */
export type KakaoSignupSession = KakaoSignupTicket & { next: string }

/**
 * Session storage only (never the URL or localStorage): it survives a refresh of the consent screen and goes away with
 * the tab. Returns whether it was really written; the caller does not continue without it.
 */
export function saveKakaoSignup(value: KakaoSignupSession, storage: StorageAccess = tabStorage): boolean {
  try {
    const encoded = JSON.stringify({ signupToken: value.signupToken, expiresAt: value.expiresAt, next: value.next })
    const target = storage()
    target.setItem(KEY, encoded)
    return target.getItem(KEY) === encoded
  } catch { return false }
}

export type KakaoSignupLookup =
  | { status: 'none' }
  | { status: 'expired'; next: string }
  | { status: 'active'; session: KakaoSignupSession }

/** `none`: nothing saved (or unreadable) — the screen was opened directly. `expired`: saved, but its time has passed. */
export function readKakaoSignup(now: number, storage: StorageAccess = tabStorage): KakaoSignupLookup {
  let value: unknown
  try { value = JSON.parse(storage().getItem(KEY) ?? 'null') } catch { return { status: 'none' } }
  if (!value || typeof value !== 'object') return { status: 'none' }
  const { signupToken, expiresAt, next } = value as Record<string, unknown>
  if (typeof signupToken !== 'string' || !signupToken || typeof expiresAt !== 'number' || !Number.isFinite(expiresAt)) return { status: 'none' }
  const path = typeof next === 'string' && next ? next : '/'
  if (now >= expiresAt) return { status: 'expired', next: path }
  return { status: 'active', session: { signupToken, expiresAt, next: path } }
}

export function clearKakaoSignup(storage: StorageAccess = tabStorage) {
  try { storage().removeItem(KEY) } catch { /* Cleanup must not block the screen. */ }
}

// ── Consent ──
// The consent model is shared with the email sign-up (consent-terms.ts).
export {
  agreedTermVersionIds, allConsentState, canSubmitConsent, consentFieldName, consentTerms, NO_CONSENT, requiredConsentGiven, toggleAllConsent,
  type ConsentChecks, type ConsentTerm,
} from './consent-terms.ts'
