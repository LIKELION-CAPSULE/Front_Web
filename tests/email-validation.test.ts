import test from 'node:test'
import assert from 'node:assert/strict'
import { validateEmailAuth, type ConsentValue } from '../src/features/auth/email-validation.ts'

// The sign-up form's consent checkboxes as GET /terms lists them today: three required, one optional.
const consents = (checked: boolean, marketing = false): ConsentValue[] => [
  { field: 'agreeTerms', name: '이용약관', required: true, checked },
  { field: 'agreePrivacy', name: '개인정보 처리방침', required: true, checked },
  { field: 'agree-PRIVACY_COLLECTION', name: '개인정보 수집 및 이용 동의', required: true, checked },
  { field: 'agree-MARKETING', name: '마케팅 정보 수신 동의', required: false, checked: marketing },
]

const valid = { email: 'study@example.com', password: 'test-password', confirmPassword: 'test-password', nickname: '공부친구', birthDate: '2000-01-01', consents: consents(true) }
test('signup reports each missing field and agreement without accepting the form', () => {
  assert.deepEqual(Object.keys(validateEmailAuth({ email: '', password: '', confirmPassword: '', nickname: '', birthDate: '', consents: consents(false) }, true, false)), ['email', 'password', 'confirmPassword', 'nickname', 'birthDate', 'agreeTerms', 'agreePrivacy', 'agree-PRIVACY_COLLECTION'])
})
test('signup rejects a short password and a different confirmation', () => {
  const errors = validateEmailAuth({ ...valid, password: 'short' }, true, true)
  assert.ok(errors.password)
  assert.ok(errors.confirmPassword)
  assert.equal(validateEmailAuth(valid, true, true).confirmPassword, undefined)
})
test('email validity comes from the native input, and whitespace alone is empty', () => {
  assert.ok(validateEmailAuth(valid, true, false).email)
  assert.ok(validateEmailAuth({ ...valid, email: '  ' }, true, true).email)
  assert.deepEqual(validateEmailAuth(valid, true, true), {})
})
test('login requires credentials without enforcing signup-only rules', () => {
  assert.deepEqual(validateEmailAuth({ ...valid, password: 'old', confirmPassword: '', nickname: '', consents: consents(false) }, false, true), {})
  assert.ok(validateEmailAuth({ ...valid, password: '' }, false, true).password)
})

test('signup requires a non-blank nickname of at most 20 characters', () => {
  for (const nickname of ['', '   ', '\t\n', '가'.repeat(21)]) {
    assert.ok(validateEmailAuth({ ...valid, nickname }, true, true).nickname)
  }
  for (const nickname of ['가', '가'.repeat(20), '  공부친구  ']) {
    assert.deepEqual(validateEmailAuth({ ...valid, nickname }, true, true), {})
  }
})

test('signup validates the server password byte limit before requesting email verification', () => {
  for (const password of ['a'.repeat(72), '가'.repeat(24), '😀'.repeat(18)]) {
    assert.deepEqual(validateEmailAuth({ ...valid, password, confirmPassword: password }, true, true), {})
  }
  for (const password of ['a'.repeat(73), '가'.repeat(25), '😀'.repeat(19)]) {
    assert.match(validateEmailAuth({ ...valid, password, confirmPassword: password }, true, true).password!, /72바이트/)
  }
})

test('nickname length follows the server Unicode code point limit, including astral characters', () => {
  for (const nickname of ['😀'.repeat(20), '가'.repeat(19) + '😀', '  😀  ']) {
    assert.equal(validateEmailAuth({ ...valid, nickname }, true, true).nickname, undefined)
  }
  for (const nickname of ['😀'.repeat(21), '가'.repeat(20) + '😀']) {
    assert.ok(validateEmailAuth({ ...valid, nickname }, true, true).nickname)
  }
})

test('login keeps accepting existing credentials without applying the signup byte limit', () => {
  const password = 'a'.repeat(73)
  assert.equal(validateEmailAuth({ ...valid, password }, false, true).password, undefined)
})

test('every required term needs its check (the new 개인정보 수집 및 이용 동의 too); the optional one never does', () => {
  const missing = consents(true).map(value => value.field === 'agree-PRIVACY_COLLECTION' ? { ...value, checked: false } : value)
  assert.deepEqual(validateEmailAuth({ ...valid, consents: missing }, true, true), { 'agree-PRIVACY_COLLECTION': '개인정보 수집 및 이용에 동의해 주세요.' })
  assert.deepEqual(validateEmailAuth({ ...valid, consents: consents(true, false) }, true, true), {})
  assert.deepEqual(validateEmailAuth({ ...valid, consents: consents(true, true) }, true, true), {})
  // Older servers with one or two required terms work the same.
  assert.deepEqual(validateEmailAuth({ ...valid, consents: consents(true).slice(0, 2) }, true, true), {})
  assert.deepEqual(Object.keys(validateEmailAuth({ ...valid, consents: consents(false).slice(0, 1) }, true, true)), ['agreeTerms'])
})
