export type BackendEnv = { BACKEND_API_ORIGIN?: string }
const DEFAULT_ORIGIN = 'https://api.capsule.ai.kr'
const PREFIX = '/api/backend'
/** The refresh cookie only needs to reach `/auth/refresh` and `/auth/logout`, like the backend's own `Path=/api/auth`. */
const COOKIE_PATH = `${PREFIX}/auth`
/** Upstream types a browser would render as a document on this origin. Everything else passes through untouched. */
const ACTIVE_CONTENT = ['text/html', 'application/xhtml+xml', 'image/svg+xml']
const MUTATION_SITES = ['same-origin', 'none']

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
  for (const name of ['authorization', 'content-type']) {
    const value = request.headers.get(name)
    if (value) headers.set(name, value)
  }
  const cookie = request.headers.get('cookie')?.split(';').map(value => value.trim()).find(value => value.startsWith('refresh_token='))
  if (cookie) headers.set('cookie', cookie)
  try {
    const response = await fetch(target, {
      method: request.method,
      headers,
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer(),
      redirect: 'manual',
      signal: AbortSignal.timeout(60_000),
    })
    const output = new Headers({ 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
    const contentType = response.headers.get('content-type')
    if (contentType) output.set('content-type', safeContentType(contentType))
    const secure = source.protocol === 'https:' || request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() === 'https'
    const flags = ['HttpOnly', 'SameSite=Lax', ...(secure ? ['Secure'] : [])]
    let rotated = false
    for (const value of response.headers.getSetCookie()) {
      if (!value.startsWith('refresh_token=')) continue
      const parts = value.split(';').map(part => part.trim())
        .filter((part, index) => index === 0 || !/^(domain|path|samesite|secure|httponly)(=|$)/i.test(part))
      output.append('set-cookie', [...parts, `Path=${COOKIE_PATH}`, ...flags].join('; '))
      rotated = true
    }
    // Clears the copy older builds scoped to `/api/backend`, so a stale token never shadows the new one.
    if (rotated) output.append('set-cookie', ['refresh_token=', `Path=${PREFIX}`, 'Max-Age=0', ...flags].join('; '))
    return new Response(response.body, { status: response.status, headers: output })
  } catch {
    return Response.json({ message: '서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.' }, { status: 502 })
  }
}
