/**
 * Whether onboarding asks for an invite code (step 2 of 2). Email sign-up already has its own invite-code field (the
 * `?ref=` link fills it, and the code is entered once the account is signed in — DemoProvider `authenticate`), so an
 * email user who left it empty is not asked again (user feedback 2026-12-01). Kakao sign-up has no such field, so
 * Kakao users are asked, as is anyone whose way of signing up is not known (`/me` `loginType` missing or new).
 * Someone who already has a code registered is never asked.
 */
export function onboardingAsksReferral(input: { referralRegistered?: boolean; loginType?: string | null }): boolean {
  if (input.referralRegistered) return false
  return input.loginType !== 'EMAIL'
}
