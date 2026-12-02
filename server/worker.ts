import { proxyBackend, type BackendEnv } from './backend-proxy'

type Env = BackendEnv & { ASSETS: { fetch: (request: Request) => Promise<Response> } }

// Only /api/* runs here (see run_worker_first in wrangler.jsonc); everything else is served as static assets.
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url)
    // Cloudflare edge sets cf-connecting-ip; never read Vercel/forwarded headers here.
    if (pathname.startsWith('/api/backend/')) return proxyBackend(request, { ...env, CLIENT_IP_HEADER: 'cf-connecting-ip' })
    return env.ASSETS.fetch(request)
  },
}
