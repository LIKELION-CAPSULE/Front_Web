import { birthDateError, koreaDay } from './birth-date.ts'
import { nicknameError } from '../profile/profile-input.ts'
import { consentRequiredMessage } from './consent-terms.ts'

/** Consent checkboxes are named by term (consent-terms.ts `consentFieldName`): agreeTerms, agreePrivacy, agree-<CODE>. */
export type AuthField = 'email' | 'password' | 'confirmPassword' | 'nickname' | 'birthDate' | 'agreeTerms' | 'agreePrivacy' | `agree-${string}`
export type AuthErrors = Partial<Record<AuthField, string>>
/** One consent checkbox as submitted: its field, the term's name, and whether it is required / checked. */
export type ConsentValue = { field: AuthField; name: string; required: boolean; checked: boolean }
export type EmailAuthValues = { email: string; password: string; confirmPassword: string; nickname: string; birthDate: string; consents: readonly ConsentValue[] }

export function validateEmailAuth(values: EmailAuthValues, signup: boolean, emailValid: boolean, today = koreaDay()): AuthErrors {
  const errors: AuthErrors = {}
  if (!values.email.trim()) errors.email = '이메일을 입력해 주세요.'
  else if (!emailValid) errors.email = '이메일 주소를 확인해 주세요.'
  if (!values.password) errors.password = '비밀번호를 입력해 주세요.'
  else if (signup && values.password.length < 8) errors.password = '비밀번호는 8자 이상 입력해 주세요.'
  else if (signup && new TextEncoder().encode(values.password).length > 72) errors.password = '비밀번호는 72바이트 이하로 입력해 주세요.'
  if (signup) {
    if (!values.confirmPassword) errors.confirmPassword = '비밀번호를 한 번 더 입력해 주세요.'
    else if (values.password !== values.confirmPassword) errors.confirmPassword = '비밀번호가 일치하지 않아요.'
    const nickname = nicknameError(values.nickname)
    if (nickname) errors.nickname = nickname
    const birthDate = birthDateError(values.birthDate, today)
    if (birthDate) errors.birthDate = birthDate
    // Every required term from `GET /terms` (SERVICE, PRIVACY, PRIVACY_COLLECTION, …), in screen order.
    for (const consent of values.consents) if (consent.required && !consent.checked) errors[consent.field] = consentRequiredMessage(consent.name)
  }
  return errors
}
