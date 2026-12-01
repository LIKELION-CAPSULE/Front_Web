import test from 'node:test'
import assert from 'node:assert/strict'
import {
  agreedTermVersionIds, allConsentState, consentAllHint, consentFieldName, consentTerms, consentValues, NO_CONSENT, setConsent, toggleAllConsent,
} from '../src/features/auth/consent-terms.ts'
import { validateEmailAuth } from '../src/features/auth/email-validation.ts'
import type { TermVersion } from '../src/shared/api/types.ts'

// The email sign-up's 「전체 동의」 and its 회원가입 button: the same helpers the Kakao consent screen uses, plus the form check.
const term = (code: string, termVersionId: number, name: string, required = true): TermVersion => ({ code, termVersionId, name, required, content: '본문' })
const SERVER_TERMS = [term('SERVICE', 5, '이용약관'), term('PRIVACY', 6, '개인정보 처리방침'), term('PRIVACY_COLLECTION', 7, '개인정보 수집 및 이용 동의'), term('MARKETING', 8, '마케팅 정보 수신 동의', false)]
const terms = consentTerms(SERVER_TERMS)

const fields = { email: 'study@example.com', password: 'test-password', confirmPassword: 'test-password', nickname: '공부친구', birthDate: '2000-01-01' }
/** What EmailAuthForm does for the button: ready when the form check finds nothing wrong. */
const ready = (values: typeof fields, checks = NO_CONSENT) => Object.keys(validateEmailAuth({ ...values, consents: consentValues(checks, terms) }, true, true)).length === 0

test('전체 동의 turns every term on, and off again when all were on', () => {
  const on = toggleAllConsent(NO_CONSENT, terms)
  assert.equal(allConsentState(on, terms), true)
  assert.deepEqual(agreedTermVersionIds(on, terms), [5, 6, 7, 8])
  const off = toggleAllConsent(on, terms)
  assert.equal(allConsentState(off, terms), false)
  assert.deepEqual(agreedTermVersionIds(off, terms), [])
})

test('turning one term off turns 전체 동의 off (mixed); turning the last one on turns it on', () => {
  const all = toggleAllConsent(NO_CONSENT, terms)
  const one = setConsent(all, 'MARKETING', false)
  assert.equal(allConsentState(one, terms), 'mixed')
  assert.equal(allConsentState(setConsent(one, 'MARKETING', true), terms), true)
  assert.equal(allConsentState(setConsent(NO_CONSENT, 'SERVICE', true), terms), 'mixed')
  // From mixed the next press turns everything on, not off.
  assert.equal(allConsentState(toggleAllConsent(one, terms), terms), true)
})

test('the submitted version ids hold only the checked terms, in screen order', () => {
  const checks = setConsent(setConsent(setConsent(NO_CONSENT, 'PRIVACY_COLLECTION', true), 'SERVICE', true), 'PRIVACY', true)
  assert.deepEqual(agreedTermVersionIds(checks, terms), [5, 6, 7])
  assert.deepEqual(agreedTermVersionIds(setConsent(checks, 'MARKETING', true), terms), [5, 6, 7, 8])
  assert.deepEqual(agreedTermVersionIds(setConsent(checks, 'SERVICE', false), terms), [6, 7])
})

test('the form check reports each unchecked required term by its field; 전체 동의 clears them all', () => {
  const missing = validateEmailAuth({ ...fields, consents: consentValues(NO_CONSENT, terms) }, true, true)
  assert.deepEqual(Object.keys(missing), ['agreeTerms', 'agreePrivacy', 'agree-PRIVACY_COLLECTION'])
  assert.deepEqual(terms.map(item => consentFieldName(item.code)), ['agreeTerms', 'agreePrivacy', 'agree-PRIVACY_COLLECTION', 'agree-MARKETING'])
  assert.deepEqual(validateEmailAuth({ ...fields, consents: consentValues(toggleAllConsent(NO_CONSENT, terms), terms) }, true, true), {})
})

test('the 회원가입 button is ready only with every required field valid and every required term checked', () => {
  const required = setConsent(setConsent(setConsent(NO_CONSENT, 'SERVICE', true), 'PRIVACY', true), 'PRIVACY_COLLECTION', true)
  assert.equal(ready(fields, required), true) // the optional term is not needed
  assert.equal(ready(fields, setConsent(required, 'PRIVACY', false)), false)
  assert.equal(ready(fields, NO_CONSENT), false)
  for (const broken of [
    { ...fields, email: '' }, { ...fields, password: 'short', confirmPassword: 'short' }, { ...fields, confirmPassword: 'other-password' },
    { ...fields, nickname: '' }, { ...fields, birthDate: '' }, { ...fields, birthDate: '2020-01-01' }, { ...fields, birthDate: '2000-02-31' },
  ]) assert.equal(ready(broken, required), false, JSON.stringify(broken))
})

test('the 전체 동의 hint names optional terms only when the server lists some', () => {
  assert.equal(consentAllHint(terms), '필수·선택 약관에 모두 동의해요.')
  assert.equal(consentAllHint(terms.filter(item => item.required)), '필수 약관에 모두 동의해요.')
})
