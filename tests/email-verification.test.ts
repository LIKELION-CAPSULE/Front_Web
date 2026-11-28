import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeVerificationCode, resendCodeLabel } from '../src/shared/lib/verification-code.ts'

test('verification input normalizes full-width digits, pasted spaces and separators', () => {
  assert.equal(normalizeVerificationCode('１２３-４５６'), '123456')
  assert.equal(normalizeVerificationCode('code: 12 34 56\n'), '123456')
  assert.equal(normalizeVerificationCode('123456789'), '123456')
  assert.equal(normalizeVerificationCode('abc---'), '')
  assert.equal(normalizeVerificationCode('12-34-56', 4), '1234')
})

test('the resend button shows the cooldown\'s seconds left, then its plain label', () => {
  assert.equal(resendCodeLabel(0, 60_000), '인증번호 다시 받기 (60초)')
  assert.equal(resendCodeLabel(17_400, 60_000), '인증번호 다시 받기 (43초)')
  assert.equal(resendCodeLabel(59_999, 60_000), '인증번호 다시 받기 (1초)')
  assert.equal(resendCodeLabel(60_000, 60_000), '인증번호 다시 받기')
})
