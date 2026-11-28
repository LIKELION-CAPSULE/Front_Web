/** Accept full-width digits, pasted spaces and separators while keeping a numeric code. */
export function normalizeVerificationCode(value: string, length = 6) {
  return value.normalize('NFKC').replace(/\D/g, '').slice(0, length)
}

/**
 * The 「인증번호 다시 받기」 button's text: while the 60-second cooldown runs it shows the seconds left, so everyone
 * (not only a mouse hovering a title) sees why it cannot be pressed yet and for how long.
 */
export function resendCodeLabel(now: number, resendAt: number): string {
  const left = Math.ceil((resendAt - now) / 1000)
  return left > 0 ? `인증번호 다시 받기 (${left}초)` : '인증번호 다시 받기'
}
