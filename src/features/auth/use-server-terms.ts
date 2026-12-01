import { useCallback, useEffect, useState } from 'react'
import { useBackend } from '@/features/backend/backend-context'
import { api } from '@/shared/api/client'
import type { TermsResponse, TermVersion } from '@/shared/api/types'

/**
 * The server terms. The backend loads them on the login screen only; asked for anywhere else (the site footer, the mobile
 * notice, the account settings' 「약관·동의」) this asks `GET /terms` itself, once, the same public call (no sign-in needed).
 * `given`: the exact list a consent screen shows. `reload` asks again after a failed read (nothing arrived).
 */
export function useServerTerms(given?: readonly TermVersion[]): { terms: readonly TermVersion[]; loading: boolean; reload: () => void } {
  const { terms: backendTerms } = useBackend()
  const loaded = given ?? backendTerms
  const [fetched, setFetched] = useState<{ terms: readonly TermVersion[] } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const needed = loaded.length === 0
  useEffect(() => {
    if (!needed) return
    let alive = true
    void api
      .request<TermsResponse>('/terms', { auth: false })
      .then((value) => { if (alive) setFetched({ terms: Array.isArray(value.terms) ? value.terms : [] }) })
      .catch(() => { if (alive) setFetched({ terms: [] }) })
    return () => { alive = false }
  }, [needed, attempt])
  const reload = useCallback(() => { setFetched(null); setAttempt((value) => value + 1) }, [])
  if (!needed) return { terms: loaded, loading: false, reload }
  return { terms: fetched?.terms ?? [], loading: fetched === null, reload }
}
