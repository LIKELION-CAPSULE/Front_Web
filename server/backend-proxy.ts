export type ClientIpHeader = 'x-vercel-forwarded-for' | 'x-real-ip' | 'cf-connecting-ip'
export type BackendEnv = {
  BACKEND_API_ORIGIN?: string
  /** Shared secret paired with `X-Capsule-Client-Ip` so the backend trusts the forwarded client IP. */
  BACKEND_PROXY_SECRET?: string
  /** Single platform-trusted header name for this runtime (Vercel: `x-vercel-forwarded-for`, Cloudflare: `cf-connecting-ip`). */
  CLIENT_IP_HEADER?: ClientIpHeader
}
const DEFAULT_ORIGIN = 'https://api.capsule.ai.kr'
const PREFIX = '/api/backend'
/** The refresh cookie only needs to reach `/auth/refresh` and `/auth/logout`, like the backend's own `Path=/api/auth`. */
const COOKIE_PATH = `${PREFIX}/auth`
/** Upstream types a browser would render as a document on this origin. Everything else passes through untouched. */
const ACTIVE_CONTENT = ['text/html', 'application/xhtml+xml', 'image/svg+xml']
const MUTATION_SITES = ['same-origin', 'none']
/** Maximum JSON request body accepted by the API proxy (1 MiB). */
const MAX_BODY_BYTES = 1_048_576

/**
 * Rejects traversal a URL parser would leave in place: encoded dots and slashes (`%2e`, `%2f`, `%5c`), double encoding
 * (`%25`), path parameters (`;`, `%3b`, e.g. `..;/`), backslashes and `.`/`..` segments. Only the pathname is checked;
 * the query string is forwarded separately.
 */
function isUnsafePath(path: string) {
  return path.startsWith('//') || /%2e|%2f|%5c|%25|%3b|;|\\/i.test(path) || path.split('/').some(segment => segment === '.' || segment === '..')
}

/**
 * HTML/XHTML/SVG from the backend would run on the app origin; serve it as inert bytes instead. A combined value
 * (`application/json, text/html`) is checked piece by piece, since a browser may honour the active one.
 */
function safeContentType(value: string) {
  const active = value.split(',').some(piece => ACTIVE_CONTENT.includes(piece.split(';')[0]!.trim().toLowerCase()))
  return active ? 'application/octet-stream' : value
}

function isIpv4(value: string): boolean {
  const parts = value.split('.')
  if (parts.length !== 4) return false
  return parts.every(part => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255)
}

/** Validates a single IPv4 or IPv6 literal (no comma chains, whitespace, or ports). */
function isSingleIp(value: string): boolean {
  if (!value || value.length > 45 || /[\s,]/.test(value)) return false
  if (isIpv4(value)) return true
  if (!value.includes(':') || !/^[0-9a-fA-F:.]+$/.test(value)) return false
  const halves = value.split('::')
  if (halves.length > 2) return false
  const groups = halves.flatMap(half => (half ? half.split(':') : []))
  let slots = 0
  for (let index = 0; index < groups.length; index++) {
    const group = groups[index]!
    if (group.includes('.')) {
      if (index !== groups.length - 1 || !isIpv4(group)) return false
      slots += 2
    } else if (/^[0-9a-fA-F]{1,4}$/.test(group)) {
      slots += 1
    } else {
      return false
    }
  }
  return halves.length === 2 ? slots < 8 : slots === 8
}

/** Same-origin gateway: the browser keeps the backend refresh cookie HttpOnly. */
export async function proxyBackend(request: Request, env: BackendEnv): Promise<Response> {
  const source = new URL(request.url)
  const caller = request.headers.get('origin')
  // Browsers without Sec-Fetch-Site keep the Origin check alone; the app's own fetches send `same-origin`.
  const site = request.headers.get('sec-fetch-site')
  if (!['GET', 'HEAD'].includes(request.method) && ((caller && caller !== source.origin) || (site && !MUTATION_SITES.includes(site.toLowerCase())))) {
    return Response.json({ message: '잘못된 요청 출처예요.' }, { status: 403 })
  }
  const path = source.pathname.slice(PREFIX.length)
  if (!source.pathname.startsWith(`${PREFIX}/`) || !path.startsWith('/') || isUnsafePath(path)) {
    return Response.json({ message: '잘못된 API 경로예요.' }, { status: 400 })
  }
  const origin = new URL(env.BACKEND_API_ORIGIN || DEFAULT_ORIGIN)
  const target = new URL(origin.origin)
  target.pathname = `/api${path}`
  target.search = source.search
  const headers = new Headers({ accept: 'application/json' })
  for (const name of ['authorization', 'content-type', 'user-agent']) {
    const value = request.headers.get(name)
    if (value) headers.set(name, value)
  }
  const proxySecret = env.BACKEND_PROXY_SECRET?.trim()
  const rawClientIp = env.CLIENT_IP_HEADER ? request.headers.get(env.CLIENT_IP_HEADER)?.trim() : null
  if (proxySecret && rawClientIp && isSingleIp(rawClientIp)) {
    headers.set('x-capsule-client-ip', rawClientIp)
    headers.set('x-capsule-proxy-secret', proxySecret)
  }
  const cookie = request.headers.get('cookie')?.split(';').map(value => value.trim()).find(value => value.startsWith('refresh_token='))
  if (cookie) headers.set('cookie', cookie)
  const secure = source.protocol === 'https:' || request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() === 'https'
  const flags = ['HttpOnly', 'SameSite=Lax', ...(secure ? ['Secure'] : [])]
  const expire = (cookiePath: string) => ['refresh_token=', `Path=${cookiePath}`, 'Max-Age=0', ...flags].join('; ')
  // Logging out always clears the refresh cookie here, even when the backend call fails, so a shared computer is not
  // signed back in on reload. Both the current and the legacy scope are cleared.
  const logout = request.method === 'POST' && path === '/auth/logout'
  const withdraw = request.method === 'DELETE' && path === '/me'
  const logoutCookies = logout ? [expire(COOKIE_PATH), expire(PREFIX)] : []
  const isRead = ['GET', 'HEAD'].includes(request.method)
  let body: ArrayBuffer | undefined
  if (!isRead) {
    const declaredLength = Number(request.headers.get('content-length'))
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
      return Response.json({ message: '요청 크기가 너무 커요.' }, { status: 413 })
    }
    body = await request.arrayBuffer()
    if (body.byteLength > MAX_BODY_BYTES) {
      return Response.json({ message: '요청 크기가 너무 커요.' }, { status: 413 })
    }
  }
  const timeout = AbortSignal.timeout(60_000)
  const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout
  try {
    const response = await fetch(target, {
      method: request.method,
      headers,
      body,
      redirect: 'manual',
      signal,
    })
    const output = new Headers({ 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
    const contentType = response.headers.get('content-type')
    if (contentType) output.set('content-type', safeContentType(contentType))
    const retryAfter = response.headers.get('retry-after')
    if (retryAfter) output.set('retry-after', retryAfter)
    let rotated = false
    for (const value of response.headers.getSetCookie()) {
      // On logout/withdrawal the gateway's own expiry below replaces whatever the backend sent for this cookie.
      if (logout || (withdraw && response.ok) || !value.startsWith('refresh_token=')) continue
      const parts = value.split(';').map(part => part.trim())
        .filter((part, index) => index === 0 || !/^(domain|path|samesite|secure|httponly)(=|$)/i.test(part))
      output.append('set-cookie', [...parts, `Path=${COOKIE_PATH}`, ...flags].join('; '))
      rotated = true
    }
    // Clears the copy older builds scoped to `/api/backend`, so a stale token never shadows the new one.
    if (rotated) output.append('set-cookie', expire(PREFIX))
    if (withdraw && response.ok) {
      output.append('set-cookie', expire(COOKIE_PATH))
      output.append('set-cookie', expire(PREFIX))
    }
    for (const value of logoutCookies) output.append('set-cookie', value)
    return new Response(response.body, { status: response.status, headers: output })
  } catch {
    const output = new Headers()
    for (const value of logoutCookies) output.append('set-cookie', value)
    return Response.json({ message: '서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.' }, { status: 502, headers: output })
  }
}
