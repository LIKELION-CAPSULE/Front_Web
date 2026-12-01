import test from 'node:test'
import assert from 'node:assert/strict'
import {
  REFERRAL_UNKNOWN_CODE_MESSAGE,
  REFERRAL_UNKNOWN_LINK_CODE_MESSAGE,
  canStartWithReferral,
  referralFieldView,
} from '../src/features/auth/referral-field-state.ts'

const valid = { status: 'valid', code: 'CAP-7K2Q', inviterNickname: '민수' } as const
const invalid = { status: 'invalid', code: 'CAP-7K2Q', message: REFERRAL_UNKNOWN_CODE_MESSAGE } as const

test('a code the server confirmed shows the chip and no error', () => {
  assert.deepEqual(referralFieldView(valid, 'CAP-7K2Q', true), { chip: true, confirmed: true, error: undefined })
})

test('a typed (not link) code that the server confirmed has no invite chip', () => {
  assert.deepEqual(referralFieldView(valid, 'CAP-7K2Q', false), { chip: false, confirmed: true, error: undefined })
})

test('a code the server refused shows only the error, even when it came from the invite link', () => {
  assert.deepEqual(referralFieldView(invalid, 'CAP-7K2Q', false), { chip: false, confirmed: false, error: REFERRAL_UNKNOWN_CODE_MESSAGE })
  assert.deepEqual(referralFieldView(invalid, 'CAP-7K2Q', true), { chip: false, confirmed: false, error: REFERRAL_UNKNOWN_LINK_CODE_MESSAGE })
})

test('other refusal messages are shown as the server wrote them', () => {
  const self = { status: 'invalid', code: 'SELF', message: '내 초대 코드는 입력할 수 없어요.' } as const
  assert.equal(referralFieldView(self, 'SELF', true).error, '내 초대 코드는 입력할 수 없어요.')
})

test('while checking, neither chip nor error is shown — even with a link code in the field', () => {
  for (const status of ['idle', 'checking'] as const) {
    assert.deepEqual(referralFieldView({ status }, 'CAP-7K2Q', true), { chip: false, confirmed: false, error: undefined })
  }
  // checking after an earlier answer keeps that answer's fields but shows nothing
  assert.deepEqual(referralFieldView({ ...valid, status: 'checking' }, 'CAP-7K2Q', true).chip, false)
  assert.equal(referralFieldView({ ...invalid, status: 'checking' }, 'CAP-7K2Q', true).error, undefined)
})

test('after the code is edited, an answer for the old code disappears (chip and error)', () => {
  assert.equal(referralFieldView(valid, 'CAP-7K2', true).chip, false)
  assert.equal(referralFieldView(valid, 'CAP-7K2X', true).confirmed, false)
  assert.equal(referralFieldView(invalid, 'CAP-7K2X', true).error, undefined)
  // case and spaces are not an edit
  assert.equal(referralFieldView(valid, ' cap-7k2q ', true).chip, true)
})

test('an emptied field shows nothing', () => {
  assert.deepEqual(referralFieldView(valid, '', true), { chip: false, confirmed: false, error: undefined })
  assert.deepEqual(referralFieldView(invalid, '  ', true), { chip: false, confirmed: false, error: undefined })
})

test('the invite step may start only with a code in the field that the server has not refused', () => {
  // empty or blank: nothing to start with (the same as 건너뛰기)
  assert.equal(canStartWithReferral({ status: 'idle' }, ''), false)
  assert.equal(canStartWithReferral({ status: 'idle' }, '   '), false)
  // typed but not asked yet, being checked, or confirmed
  assert.equal(canStartWithReferral({ status: 'idle' }, 'cap-7k2q'), true)
  assert.equal(canStartWithReferral({ status: 'checking' }, 'CAP-7K2Q'), true)
  assert.equal(canStartWithReferral({ ...invalid, status: 'checking' }, 'CAP-7K2Q'), true)
  assert.equal(canStartWithReferral(valid, 'CAP-7K2Q'), true)
  // the server refused this code
  assert.equal(canStartWithReferral(invalid, 'CAP-7K2Q'), false)
  assert.equal(canStartWithReferral(invalid, ' cap-7k2q '), false)
})

test('an answer for another code does not block the code now in the field, and an emptied link code blocks', () => {
  assert.equal(canStartWithReferral(invalid, 'CAP-7K2'), true)
  assert.equal(canStartWithReferral(valid, ''), false)
})
