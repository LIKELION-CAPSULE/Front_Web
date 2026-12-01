import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { onboardingAsksReferral } from '../src/features/auth/onboarding-referral.ts'
import { LocalBetaStore } from '../src/features/local-demo/store.ts'

// Onboarding step 2 (초대 코드) is for Kakao sign-ups: the email sign-up form already has the invite-code field, so an
// email user who left it empty was asked a second time (user feedback 2026-12-01).

test('an email sign-up is not asked again, whether or not it entered a code', () => {
  assert.equal(onboardingAsksReferral({ loginType: 'EMAIL' }), false)
  assert.equal(onboardingAsksReferral({ loginType: 'EMAIL', referralRegistered: false }), false)
  assert.equal(onboardingAsksReferral({ loginType: 'EMAIL', referralRegistered: true }), false)
})

test('a Kakao sign-up is asked, unless a code is already registered', () => {
  assert.equal(onboardingAsksReferral({ loginType: 'KAKAO' }), true)
  assert.equal(onboardingAsksReferral({ loginType: 'KAKAO', referralRegistered: false }), true)
  assert.equal(onboardingAsksReferral({ loginType: 'KAKAO', referralRegistered: true }), false)
})

test('an unknown way of signing up is asked as before', () => {
  assert.equal(onboardingAsksReferral({}), true)
  assert.equal(onboardingAsksReferral({ loginType: null }), true)
  assert.equal(onboardingAsksReferral({ loginType: 'APPLE' }), true)
  assert.equal(onboardingAsksReferral({ referralRegistered: true }), false)
})

test('local mock: /me says EMAIL for an email sign-up and KAKAO for a Kakao first sign-up', async () => {
  const server = await createServer({ configFile: false, envDir: false, logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, watch: null }, resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } } })
  try {
    const { createLocalTransport } = await server.ssrLoadModule('/src/features/local-demo/transport.ts') as typeof import('../src/features/local-demo/transport.ts')
    const store = new LocalBetaStore(null)
    const fetch = createLocalTransport(store, async () => new Response('asset'), 'http://local.test')
    const call = async (path: string, method: string, body?: object) => {
      const response = await fetch(`http://local.test/api/backend${path}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) })
      return (await response.json()).data
    }
    const email = await call('/auth/email/signup', 'POST', { verificationToken: 'x', password: 'x', nickname: '이메일', agreedTermVersionIds: [990501, 990502, 990503], birthDate: '2000-01-01', deviceHash: 'd' })
    assert.equal(email.loginType, 'EMAIL')
    assert.equal(onboardingAsksReferral({ loginType: (await call('/me', 'GET')).loginType }), false)

    store.reset('guest')
    const ticket = await (await fetch('http://local.test/api/backend/auth/social/KAKAO', { method: 'POST', body: JSON.stringify({ code: 'new-user', redirectUri: 'x', deviceHash: 'd' }) })).json()
    const kakao = await call('/auth/social/KAKAO/signup', 'POST', { signupToken: ticket.detail.signupToken, agreedTermVersionIds: [990501, 990502, 990503], deviceHash: 'd' })
    assert.equal(kakao.loginType, 'KAKAO')
    assert.equal(onboardingAsksReferral({ loginType: (await call('/me', 'GET')).loginType }), true)
  } finally { await server.close() }
})
