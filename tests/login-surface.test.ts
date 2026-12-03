import test from 'node:test'
import assert from 'node:assert/strict'
import { loginSurface } from '../src/features/auth/login-variants/login-surface.ts'

test('/login 첫 화면은 대사창에, 이메일 폼·가입·약관 동의는 오른쪽 패널에 띄운다', () => {
  assert.equal(loginSurface('/login', ''), 'dialogue')
  assert.equal(loginSurface('/login/', '?next=%2Fhome'), 'dialogue')
  assert.equal(loginSurface('/login', '?mode=unknown'), 'dialogue')
  for (const mode of ['login', 'signup', 'forgot-password', 'waitlist']) {
    assert.equal(loginSurface('/login', `?mode=${mode}&next=%2Fhome`), 'panel', mode)
  }
  assert.equal(loginSurface('/login', '?token=abc'), 'panel')
  assert.equal(loginSurface('/login/kakao-terms', ''), 'panel')
})
