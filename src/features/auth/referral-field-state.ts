import { normalizeReferralCode } from './referral-code.ts'

export interface ReferralFieldValidationState {
  status: 'idle' | 'checking' | 'valid' | 'invalid'
  message?: string
  inviterNickname?: string
  /** The code the server answered for. A result for a code that is no longer in the field is not shown. */
  code?: string
}

/** What the server says about a code it does not know; the invite-link wording below replaces it for link codes. */
export const REFERRAL_UNKNOWN_CODE_MESSAGE = '확인할 수 없는 코드예요. 지우거나 고쳐 주세요'
export const REFERRAL_UNKNOWN_LINK_CODE_MESSAGE = '초대 링크의 코드를 확인할 수 없어요. 지우거나 고쳐 주세요'

export interface ReferralFieldView {
  /** 「○○님의 초대로 왔어요」 chip: only for a code the server has confirmed. */
  chip: boolean
  /** 「확인된 코드예요」 line. */
  confirmed: boolean
  /** Error text, never together with the chip. */
  error: string | undefined
}

/**
 * One rule for every place the referral field is used: the chip and the confirmation only for a `valid`
 * answer about the code that is in the field now, the error only for an `invalid` one, nothing while
 * `checking` or after the code was edited.
 */
export function referralFieldView(
  validation: ReferralFieldValidationState,
  value: string,
  fromInviteLink: boolean,
): ReferralFieldView {
  const current = normalizeReferralCode(value)
  const applies = current.length > 0 && (validation.code === undefined || validation.code === current)
  if (applies && validation.status === 'valid') return { chip: fromInviteLink, confirmed: true, error: undefined }
  if (applies && validation.status === 'invalid' && validation.message) {
    const error =
      fromInviteLink && validation.message === REFERRAL_UNKNOWN_CODE_MESSAGE
        ? REFERRAL_UNKNOWN_LINK_CODE_MESSAGE
        : validation.message
    return { chip: false, confirmed: false, error }
  }
  return { chip: false, confirmed: false, error: undefined }
}
