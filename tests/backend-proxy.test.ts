import test from 'node:test'
import assert from 'node:assert/strict'
import { proxyBackend } from '../server/backend-proxy.ts'

test('gateway uses the current public API domain by default and preserves its wire envelope', async t => {
  t.mock.method(globalThis, 'fetch', async (url: URL) => {
    assert.equal(String(url), 'https://api.capsule.ai.kr/api/terms')
    return Response.json({ success: true, data: { terms: [] } })
  })
  const response = await proxyBackend(new Request('https://front.example/api/backend/terms'), {})
  assert.deepEqual(await response.json(), { success: true, data: { terms: [] } })
})

test('gateway maps only API paths and forwards only the refresh cookie and required headers', async t => {
  let target = ''
  let options: RequestInit | undefined
  t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
    target = String(url); options = init
    return Response.json({ ok: true })
  })
  const response = await proxyBackend(new Request('https://front.example/api/backend/me/memories?status=ALL', {
    headers: { cookie: 'analytics=secret; refresh_token=refresh; unrelated=private', authorization: 'Bearer access', 'x-private': 'secret' },
  }), { BACKEND_API_ORIGIN: 'https://backend.example' })
  assert.equal(response.status, 200)
  assert.equal(target, 'https://backend.example/api/me/memories?status=ALL')
  const headers = new Headers(options?.headers)
  assert.equal(headers.get('cookie'), 'refresh_token=refresh')
  assert.equal(headers.get('authorization'), 'Bearer access')
  assert.equal(headers.has('x-private'), false)
  assert.equal(response.headers.get('cache-control'), 'no-store')
})

test('refresh cookie becomes same-origin HttpOnly with correct production and local flags', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 204, headers: {
    'set-cookie': 'refresh_token=rotated; Domain=backend.example; Path=/api/auth; Secure; SameSite=None; Max-Age=3600',
  } }))
  for (const origin of ['http://localhost:5173', 'https://front.example']) {
    const response = await proxyBackend(new Request(origin + '/api/backend/auth/refresh', { method: 'POST' }), {})
    const [cookie, legacy] = response.headers.getSetCookie() as [string, string]
    // Scoped like the backend's own `Path=/api/auth`: still sent to /api/backend/auth/refresh and /auth/logout.
    assert.match(cookie, /^refresh_token=rotated;.*Path=\/api\/backend\/auth(;|$)/)
    assert.match(cookie, /HttpOnly/)
    assert.match(cookie, /SameSite=Lax/)
    assert.match(cookie, /Max-Age=3600/)
    assert.doesNotMatch(cookie, /Domain=/i)
    assert.equal(cookie.includes('Secure'), origin.startsWith('https:'))
    // The copy older builds scoped to /api/backend is expired so it cannot shadow the rotated token.
    assert.match(legacy, /^refresh_token=; Path=\/api\/backend; Max-Age=0; HttpOnly; SameSite=Lax/)
  }
})

test('refresh cookie is Secure behind a TLS-terminating proxy', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 204, headers: { 'set-cookie': 'refresh_token=rotated; Path=/api/auth' } }))
  const response = await proxyBackend(new Request('http://front.example/api/backend/auth/refresh', { method: 'POST', headers: { 'x-forwarded-proto': 'https' } }), {})
  assert.match(response.headers.getSetCookie()[0]!, /; Secure/)
})

test('refresh and logout requests still forward the narrowed refresh cookie', async t => {
  const cookies: (string | null)[] = []
  t.mock.method(globalThis, 'fetch', async (_url: URL, init: RequestInit) => {
    cookies.push(new Headers(init.headers).get('cookie'))
    return new Response(null, { status: 204 })
  })
  for (const path of ['/api/backend/auth/refresh', '/api/backend/auth/logout']) {
    await proxyBackend(new Request('https://front.example' + path, {
      method: 'POST', headers: { cookie: 'refresh_token=current', origin: 'https://front.example', 'sec-fetch-site': 'same-origin' },
    }), {})
  }
  assert.deepEqual(cookies, ['refresh_token=current', 'refresh_token=current'])
})

test('gateway rejects foreign-origin mutations before contacting the backend', async t => {
  const fetch = t.mock.method(globalThis, 'fetch')
  const response = await proxyBackend(new Request('https://front.example/api/backend/auth/logout', { method: 'POST', headers: { origin: 'https://attacker.example' } }), {})
  assert.equal(response.status, 403)
  assert.equal(fetch.mock.callCount(), 0)
})

test('gateway preserves request JSON and backend error statuses', async t => {
  t.mock.method(globalThis, 'fetch', async (_url: URL, init: RequestInit) => {
    assert.equal(new TextDecoder().decode(init.body as ArrayBuffer), '{"nickname":"tester"}')
    return Response.json({ code: 'INVALID_NICKNAME' }, { status: 400 })
  })
  const response = await proxyBackend(new Request('http://localhost:5173/api/backend/me', { method: 'PATCH', body: '{"nickname":"tester"}' }), {})
  assert.equal(response.status, 400)
  assert.deepEqual(await response.json(), { code: 'INVALID_NICKNAME' })
})

test('upstream failure is a readable 502 and never a fake success', async t => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('network') })
  const response = await proxyBackend(new Request('https://front.example/api/backend/me'), {})
  assert.equal(response.status, 502)
})

test('JSON, problem JSON, event streams and missing types pass through unchanged', async t => {
  for (const type of ['application/json', 'application/problem+json', 'text/event-stream', 'text/event-stream; charset=utf-8', null]) {
    t.mock.method(globalThis, 'fetch', async () => {
      const upstream = new Response('data: hi\n\n', { headers: type ? { 'content-type': type } : {} })
      if (!type) upstream.headers.delete('content-type')
      return upstream
    })
    const response = await proxyBackend(new Request('https://front.example/api/backend/mates/1/messages', {
      method: 'POST', headers: { origin: 'https://front.example', 'sec-fetch-site': 'same-origin' },
    }), {})
    assert.equal(response.headers.get('content-type'), type)
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(await response.text(), 'data: hi\n\n')
  }
})

test('event stream bodies are relayed as a stream, not buffered', async t => {
  const encoder = new TextEncoder()
  let push!: (text: string) => void
  let close!: () => void
  const body = new ReadableStream<Uint8Array>({ start(controller) {
    push = text => controller.enqueue(encoder.encode(text)); close = () => controller.close()
  } })
  t.mock.method(globalThis, 'fetch', async () => new Response(body, { headers: { 'content-type': 'text/event-stream' } }))
  const response = await proxyBackend(new Request('https://front.example/api/backend/mates/1/messages', { method: 'POST' }), {})
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  push('event: delta\ndata: 1\n\n')
  assert.equal((await reader.read()).value, 'event: delta\ndata: 1\n\n')
  close()
  assert.equal((await reader.read()).done, true)
})

test('HTML, XHTML and SVG responses are served as inert bytes', async t => {
  for (const type of ['text/html', 'text/HTML; charset=utf-8', 'application/xhtml+xml', 'image/svg+xml']) {
    t.mock.method(globalThis, 'fetch', async () => new Response('<script>alert(1)</script>', { status: 502, headers: { 'content-type': type } }))
    const response = await proxyBackend(new Request('https://front.example/api/backend/terms'), {})
    assert.equal(response.status, 502)
    assert.equal(response.headers.get('content-type'), 'application/octet-stream')
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
  }
})

test('encoded or literal traversal paths are rejected before contacting the backend', async t => {
  const fetch = t.mock.method(globalThis, 'fetch')
  // Encoded dots, slashes and backslashes survive URL parsing, so the gateway rejects them itself.
  for (const path of ['/me/x%2e%2e', '/me/%2E%2E%2Fadmin', '/me%2fadmin', '/me%2Fadmin', '/me%5cadmin', '/me%5Cadmin', '//evil.example/x']) {
    const response = await proxyBackend(new Request('https://front.example/api/backend' + path), {})
    assert.equal(response.status, 400, path)
  }
  // Literal `..`, `%2e%2e` segments and backslashes are resolved by the parser; escaping the prefix still fails.
  for (const path of ['/../../admin', '/%2e%2e/admin', '/me\\..\\..\\admin']) {
    const response = await proxyBackend(new Request('https://front.example/api/backend' + path), {})
    assert.equal(response.status, 400, path)
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('cross-site mutations are rejected by Sec-Fetch-Site even without an Origin header', async t => {
  const fetch = t.mock.method(globalThis, 'fetch')
  for (const site of ['cross-site', 'same-site']) {
    const response = await proxyBackend(new Request('https://front.example/api/backend/auth/logout', { method: 'POST', headers: { 'sec-fetch-site': site } }), {})
    assert.equal(response.status, 403, site)
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('same-origin, direct and header-less mutations still reach the backend', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true }))
  for (const headers of [{ 'sec-fetch-site': 'same-origin', origin: 'https://front.example' }, { 'sec-fetch-site': 'none' }, {}]) {
    const response = await proxyBackend(new Request('https://front.example/api/backend/auth/refresh', { method: 'POST', headers }), {})
    assert.equal(response.status, 200)
  }
  // Cross-site reads (GET) are not blocked: they carry no state change.
  await proxyBackend(new Request('https://front.example/api/backend/terms', { headers: { 'sec-fetch-site': 'cross-site' } }), {})
  assert.equal(fetch.mock.callCount(), 4)
})

test('double-encoded and semicolon path tricks are rejected, while query strings stay free', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async (url: URL) => Response.json({ url: String(url) }))
  for (const path of ['/%252e%252e/%252e%252e/admin', '/me/%252F', '/..;/..;/admin', '/me;jsessionid=x', '/me%3bx', '/me%3Bx']) {
    const response = await proxyBackend(new Request('https://front.example/api/backend' + path), {})
    assert.equal(response.status, 400, path)
  }
  assert.equal(fetch.mock.callCount(), 0)
  const response = await proxyBackend(new Request('https://front.example/api/backend/me/memories?q=a;b%25c'), {})
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { url: 'https://api.capsule.ai.kr/api/me/memories?q=a;b%25c' })
})

test('combined Content-Type values naming an active type are neutralised; normal single types are not', async t => {
  const cases: [string, string][] = [
    ['application/json, text/html', 'application/octet-stream'],
    ['text/plain;charset=utf-8, text/html', 'application/octet-stream'],
    ['text/event-stream, image/svg+xml', 'application/octet-stream'],
    ['application/json; charset=utf-8', 'application/json; charset=utf-8'],
    ['text/event-stream; charset=utf-8', 'text/event-stream; charset=utf-8'],
    ['application/problem+json', 'application/problem+json'],
  ]
  for (const [upstream, expected] of cases) {
    t.mock.method(globalThis, 'fetch', async () => new Response('{}', { headers: { 'content-type': upstream } }))
    const response = await proxyBackend(new Request('https://front.example/api/backend/terms'), {})
    assert.equal(response.headers.get('content-type'), expected, upstream)
  }
})

test('a legacy /api/backend cookie still refreshes, then is replaced by the /api/backend/auth cookie', async t => {
  let sent: string | null = null
  t.mock.method(globalThis, 'fetch', async (_url: URL, init: RequestInit) => {
    sent = new Headers(init.headers).get('cookie')
    return Response.json({ accessToken: 'access' }, { headers: { 'set-cookie': 'refresh_token=rotated; Path=/api/auth; HttpOnly; Max-Age=3600' } })
  })
  // The browser sends the old Path=/api/backend cookie to /api/backend/auth/refresh as well.
  const response = await proxyBackend(new Request('https://front.example/api/backend/auth/refresh', {
    method: 'POST', headers: { cookie: 'refresh_token=legacy', origin: 'https://front.example', 'sec-fetch-site': 'same-origin' },
  }), {})
  assert.equal(sent, 'refresh_token=legacy')
  assert.equal(response.status, 200)
  assert.deepEqual(response.headers.getSetCookie(), [
    'refresh_token=rotated; Max-Age=3600; Path=/api/backend/auth; HttpOnly; SameSite=Lax; Secure',
    'refresh_token=; Path=/api/backend; Max-Age=0; HttpOnly; SameSite=Lax; Secure',
  ])
  // Responses that do not rotate the cookie leave the browser's cookies alone.
  t.mock.method(globalThis, 'fetch', async () => Response.json({ code: 'REFRESH_TOKEN_INVALID' }, { status: 401 }))
  const failed = await proxyBackend(new Request('https://front.example/api/backend/auth/refresh', { method: 'POST' }), {})
  assert.deepEqual(failed.headers.getSetCookie(), [])
})

test('CSRF checks each signal on its own: a foreign Origin or a cross-site Sec-Fetch-Site is enough', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true }))
  const send = (headers: Record<string, string>) =>
    proxyBackend(new Request('https://front.example/api/backend/auth/logout', { method: 'POST', headers }), {})
  assert.equal((await send({ origin: 'https://attacker.example' })).status, 403)
  assert.equal((await send({ origin: 'https://attacker.example', 'sec-fetch-site': 'same-origin' })).status, 403)
  assert.equal((await send({ 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal((await send({ origin: 'https://front.example', 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal(fetch.mock.callCount(), 0)
  assert.equal((await send({ origin: 'https://front.example' })).status, 200)
  assert.equal((await send({ 'sec-fetch-site': 'same-origin' })).status, 200)
  assert.equal(fetch.mock.callCount(), 2)
})

const LOGOUT_EXPIRY = [
  'refresh_token=; Path=/api/backend/auth; Max-Age=0; HttpOnly; SameSite=Lax; Secure',
  'refresh_token=; Path=/api/backend; Max-Age=0; HttpOnly; SameSite=Lax; Secure',
]
const logoutRequest = () => new Request('https://front.example/api/backend/auth/logout', {
  method: 'POST', headers: { cookie: 'refresh_token=current', origin: 'https://front.example', 'sec-fetch-site': 'same-origin' },
})

test('logout clears the refresh cookie on both paths, whether or not the backend expires it', async t => {
  for (const upstream of [
    new Response(null, { status: 204 }),
    new Response(null, { status: 204, headers: { 'set-cookie': 'refresh_token=; Path=/api/auth; Max-Age=0' } }),
    Response.json({ code: 'INTERNAL_ERROR' }, { status: 500 }),
  ]) {
    t.mock.method(globalThis, 'fetch', async () => upstream)
    const response = await proxyBackend(logoutRequest(), {})
    assert.equal(response.status, upstream.status)
    assert.deepEqual(response.headers.getSetCookie(), LOGOUT_EXPIRY)
  }
})

test('logout still clears the refresh cookie when the backend cannot be reached', async t => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('network') })
  const response = await proxyBackend(logoutRequest(), {})
  assert.equal(response.status, 502)
  assert.deepEqual(response.headers.getSetCookie(), LOGOUT_EXPIRY)
  assert.equal(typeof (await response.json()).message, 'string')
})

test('requests other than POST /auth/logout never get the logout expiry', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true }))
  for (const [method, path] of [['POST', '/auth/email/login'], ['POST', '/auth/refresh'], ['GET', '/auth/logout'], ['GET', '/home'], ['POST', '/auth/logout/extra']]) {
    const response = await proxyBackend(new Request('https://front.example/api/backend' + path, { method }), {})
    assert.deepEqual(response.headers.getSetCookie(), [], `${method} ${path}`)
  }
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('network') })
  const failed = await proxyBackend(new Request('https://front.example/api/backend/auth/refresh', { method: 'POST' }), {})
  assert.equal(failed.status, 502)
  assert.deepEqual(failed.headers.getSetCookie(), [])
})

test('proxy forwards Retry-After, clears refresh cookie on successful DELETE /me, and rejects >1 MiB bodies', async t => {
  let forwardedHeaders: Headers | null = null
  t.mock.method(globalThis, 'fetch', async (_url: URL, init: RequestInit) => {
    forwardedHeaders = new Headers(init.headers)
    return new Response(null, { status: 204, headers: { 'retry-after': '30' } })
  })
  const withdraw = await proxyBackend(new Request('https://front.example/api/backend/me', {
    method: 'DELETE',
    headers: { origin: 'https://front.example', 'sec-fetch-site': 'same-origin', 'x-forwarded-for': '203.0.113.10' },
  }), {})
  assert.equal(withdraw.status, 204)
  assert.equal(forwardedHeaders!.get('x-forwarded-for'), null)
  assert.equal(forwardedHeaders!.get('x-capsule-client-ip'), null)
  assert.equal(forwardedHeaders!.get('x-capsule-proxy-secret'), null)
  assert.equal(withdraw.headers.get('retry-after'), '30')
  assert.deepEqual(withdraw.headers.getSetCookie(), LOGOUT_EXPIRY)

  const fetchMock = t.mock.method(globalThis, 'fetch')
  const oversized = await proxyBackend(new Request('https://front.example/api/backend/me', {
    method: 'PATCH',
    headers: { origin: 'https://front.example', 'sec-fetch-site': 'same-origin', 'content-length': String(2_000_000) },
    body: '{}',
  }), {})
  assert.equal(oversized.status, 413)
  assert.equal(fetchMock.mock.callCount(), 0)
})

test('proxy sends X-Capsule-Client-Ip + X-Capsule-Proxy-Secret only from the fixed runtime header with a valid single IP', async t => {
  let sent: Headers | null = null
  t.mock.method(globalThis, 'fetch', async (_url: URL, init: RequestInit) => {
    sent = new Headers(init.headers)
    return Response.json({ ok: true })
  })

  // Vercel runtime: uses only x-vercel-forwarded-for, ignoring spoofed cf-connecting-ip.
  await proxyBackend(new Request('https://front.example/api/backend/me', {
    headers: { 'cf-connecting-ip': '198.51.100.99', 'x-vercel-forwarded-for': '203.0.113.10' },
  }), { BACKEND_PROXY_SECRET: 'shared-secret', CLIENT_IP_HEADER: 'x-vercel-forwarded-for' })
  assert.equal(sent!.get('x-capsule-client-ip'), '203.0.113.10')
  assert.equal(sent!.get('x-capsule-proxy-secret'), 'shared-secret')

  // Cloudflare runtime: uses only cf-connecting-ip (IPv6 supported), ignoring spoofed x-vercel-forwarded-for.
  await proxyBackend(new Request('https://front.example/api/backend/me', {
    headers: { 'x-vercel-forwarded-for': '198.51.100.99', 'cf-connecting-ip': '2001:db8::1' },
  }), { BACKEND_PROXY_SECRET: 'shared-secret', CLIENT_IP_HEADER: 'cf-connecting-ip' })
  assert.equal(sent!.get('x-capsule-client-ip'), '2001:db8::1')
  assert.equal(sent!.get('x-capsule-proxy-secret'), 'shared-secret')

  // Rejects multi-IP chains, malformed strings, or missing secret.
  for (const [ip, secret] of [
    ['203.0.113.10, 198.51.100.1', 'shared-secret'],
    ['not-an-ip', 'shared-secret'],
    ['203.0.113.999', 'shared-secret'],
    ['203.0.113.10', ''],
  ] as const) {
    await proxyBackend(new Request('https://front.example/api/backend/me', {
      headers: { 'x-vercel-forwarded-for': ip },
    }), { BACKEND_PROXY_SECRET: secret, CLIENT_IP_HEADER: 'x-vercel-forwarded-for' })
    assert.equal(sent!.get('x-capsule-client-ip'), null, `${ip}/${secret}`)
    assert.equal(sent!.get('x-capsule-proxy-secret'), null, `${ip}/${secret}`)
  }
})
