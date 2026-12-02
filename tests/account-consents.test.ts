import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { ApiError } from '../src/shared/api/client.ts'
import { consentDate, consentsApiEnabled, consentsUnsupported, consentView } from '../src/features/auth/account-consents.ts'
import { consentRecord, createServerConsentsPort } from '../src/features/backend/consents-port.ts'
import { LocalBetaStore } from '../src/features/local-demo/store.ts'

// The account settings' 「약관」 tab: agreement state and the optional-term switch, behind a (proposed) consent API.

test('the consent UI is enabled by default now that 56 · 57 are deployed, and can be disabled with off', () => {
  assert.equal(consentsApiEnabled({}), true)
  assert.equal(consentsApiEnabled({ DEV: false, VITE_DATA_SOURCE: 'mock' }), true)
  assert.equal(consentsApiEnabled({ DEV: true, VITE_DATA_SOURCE: 'api' }), true)
  assert.equal(consentsApiEnabled({ DEV: true }), true)
  assert.equal(consentsApiEnabled({ DEV: false, VITE_ACCOUNT_CONSENTS_API: 'on' }), true)
  assert.equal(consentsApiEnabled({ DEV: true, VITE_ACCOUNT_CONSENTS_API: 'off' }), false)
  assert.equal(consentsApiEnabled({ DEV: false, VITE_ACCOUNT_CONSENTS_API: 'off' }), false)
})

test('a server without the API (404 · 405 · 501) hides the consent UI; other failures do not', () => {
  for (const status of [404, 405, 501]) assert.equal(consentsUnsupported(new ApiError('x', status)), true, String(status))
  for (const status of [400, 401, 500, 502, 503]) assert.equal(consentsUnsupported(new ApiError('x', status)), false, String(status))
  assert.equal(consentsUnsupported(new TypeError('network')), false)
  assert.equal(consentsUnsupported(undefined), false)
})

test('rows: required = 「필수 · 동의함」 locked; optional = switch with the agreement or withdrawal date', () => {
  assert.deepEqual(consentView({ required: true }, { code: 'SERVICE', agreed: true, agreedAt: '2026-11-29T10:12:00+09:00' }), { text: '필수 · 동의함 · 2026-11-29', agreed: true, locked: true })
  assert.deepEqual(consentView({ required: false }, { code: 'MARKETING', agreed: true, agreedAt: '2026-11-29T10:12:00+09:00' }), { text: '선택 · 동의함 · 2026-11-29', agreed: true, locked: false })
  assert.deepEqual(consentView({ required: false }, { code: 'MARKETING', agreed: false, withdrawnAt: '2026-12-01T09:00:00+09:00' }), { text: '선택 · 철회함 · 2026-12-01', agreed: false, locked: false })
  assert.deepEqual(consentView({ required: false }, { code: 'MARKETING', agreed: false }), { text: '선택 · 동의 안 함', agreed: false, locked: false })
  assert.deepEqual(consentView({ required: false }, undefined), { text: '선택 · 동의 안 함', agreed: false, locked: false })
  // A required term the server does not show as agreed is not claimed either way; no date the server did not send.
  assert.deepEqual(consentView({ required: true }, undefined), { text: '필수 · 동의 내역을 확인하지 못했어요', agreed: false, locked: true })
  assert.deepEqual(consentView({ required: true }, { code: 'SERVICE', agreed: true }), { text: '필수 · 동의함', agreed: true, locked: true })
})

test('dates are Seoul calendar days whatever the machine zone, and a bad time gives none', () => {
  assert.equal(consentDate('2026-11-29T16:00:00Z'), '2026-11-30')
  assert.equal(consentDate('2026-11-29T10:12:00+09:00'), '2026-11-29')
  assert.equal(consentDate('nope'), undefined)
  assert.equal(consentDate(undefined), undefined)
})

test('adapter: the server item becomes a record with latestTermVersionId; unusable items are dropped', () => {
  assert.deepEqual(consentRecord({ code: ' MARKETING ', agreed: false, termVersionId: 4, agreedAt: null, withdrawnAt: '2026-12-01T09:00:00+09:00', latestTermVersionId: 5 }),
    { code: 'MARKETING', agreed: false, withdrawnAt: '2026-12-01T09:00:00+09:00', termVersionId: 4, latestTermVersionId: 5 })
  assert.deepEqual(consentRecord({ code: 'SERVICE', agreed: true, agreedAt: 'garbage' }), { code: 'SERVICE', agreed: true })
  assert.equal(consentRecord({ agreed: true }), null)
  assert.equal(consentRecord(null), null)
})

test('adapter port: GET /me/consents and PUT /me/consents/{code} with the agreed version', async () => {
  const calls: { path: string; options: { method?: string; body?: unknown } | undefined }[] = []
  const client = { request: async <T>(path: string, options?: { method?: string; body?: unknown }) => {
    calls.push({ path, options })
    if (path === '/me/consents') return { consents: [{ code: 'SERVICE', agreed: true }, { agreed: true }, { code: 'MARKETING', agreed: false }] } as T
    return { code: 'MARKETING', agreed: options?.body && (options.body as { agreed: boolean }).agreed, agreedAt: '2026-12-01T09:00:00+09:00' } as T
  } }
  const port = createServerConsentsPort(client)
  assert.deepEqual((await port.load()).map(record => record.code), ['SERVICE', 'MARKETING'])
  assert.deepEqual(await port.set('MARKETING', true, 990504), { code: 'MARKETING', agreed: true, agreedAt: '2026-12-01T09:00:00+09:00' })
  await port.set('MARKETING', false, 990504)
  assert.deepEqual(calls.slice(1).map(call => [call.path, call.options?.method, call.options?.body]), [
    ['/me/consents/MARKETING', 'PUT', { agreed: true, termVersionId: 990504 }],
    ['/me/consents/MARKETING', 'PUT', { agreed: false }],
  ])
  // A reply without a body (204) is taken as done.
  const quiet = createServerConsentsPort({ request: async <T>() => null as T })
  assert.deepEqual(await quiet.set('MARKETING', false, 990504), { code: 'MARKETING', agreed: false })
})

test('local mock: required terms are agreed and cannot be withdrawn; marketing toggles, keeps its dates, and follows sign-up', async () => {
  const server = await createServer({ configFile: false, envDir: false, logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, watch: null }, resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } } })
  try {
    const { createLocalTransport } = await server.ssrLoadModule('/src/features/local-demo/transport.ts') as typeof import('../src/features/local-demo/transport.ts')
    const store = new LocalBetaStore(null)
    const fetch = createLocalTransport(store, async () => new Response('asset'), 'http://local.test')
    const call = async (path: string, method = 'GET', body?: object) => {
      const response = await fetch(`http://local.test/api/backend${path}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) })
      return { status: response.status, json: await response.json() }
    }
    const list = (await call('/me/consents')).json.data.consents as { code: string; agreed: boolean; agreedAt: string | null; withdrawnAt: string | null; required: boolean }[]
    assert.deepEqual(list.map(item => [item.code, item.required, item.agreed]), [['SERVICE', true, true], ['PRIVACY', true, true], ['PRIVACY_COLLECTION', true, true], ['MARKETING', false, true]])

    assert.equal((await call('/me/consents/SERVICE', 'PUT', { agreed: false })).json.code, 'TERMS_REQUIRED')
    assert.equal((await call('/me/consents/NOPE', 'PUT', { agreed: false })).status, 404)
    assert.equal((await call('/me/consents/MARKETING', 'PUT', { agreed: true })).status, 400, 'agreeing names the version')

    const withdrawn = (await call('/me/consents/MARKETING', 'PUT', { agreed: false })).json.data
    assert.equal(withdrawn.agreed, false)
    assert.ok(withdrawn.withdrawnAt)
    const again = (await call('/me/consents/MARKETING', 'PUT', { agreed: true, termVersionId: 990504 })).json.data
    assert.equal(again.agreed, true)
    assert.ok(again.agreedAt)

    // A new email sign-up that did not tick 마케팅 starts without it.
    await call('/auth/email/signup', 'POST', { verificationToken: 'x', password: 'x', nickname: '새 계정', agreedTermVersionIds: [990501, 990502, 990503], birthDate: '2000-01-01', deviceHash: 'd' })
    const fresh = (await call('/me/consents')).json.data.consents as typeof list
    assert.deepEqual(fresh.map(item => [item.code, item.agreed]), [['SERVICE', true], ['PRIVACY', true], ['PRIVACY_COLLECTION', true], ['MARKETING', false]])
  } finally { await server.close() }
})
