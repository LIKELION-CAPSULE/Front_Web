import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '@/shared/api/client'
import { consentsApiEnabled, consentsUnsupported, type ConsentRecord } from '@/features/auth/account-consents'
import type { ConsentTerm } from '@/features/auth/consent-terms'
import { createServerConsentsPort } from '@/features/backend/consents-port'

/**
 * This account's agreements for the 「약관」 tab.
 * - `off`: no consent API (not enabled for this build, or the server answered 404/405/501): the tab stays read-only.
 * - `loading` / `error`: the read is under way / failed otherwise (`retry`).
 * - `ready`: `records` by term code; `toggle` withdraws or agrees again to an optional term (one change at a time).
 */
export type AccountConsents =
  | { status: 'off' }
  | { status: 'loading' }
  | { status: 'error'; retry: () => void }
  | { status: 'ready'; records: Readonly<Record<string, ConsentRecord>>; pending: string | null; error: string; toggle: (term: ConsentTerm, agreed: boolean) => void }

export function useAccountConsents(): AccountConsents {
  const enabled = useMemo(() => consentsApiEnabled(import.meta.env), [])
  const port = useMemo(() => createServerConsentsPort(api), [])
  const [load, setLoad] = useState<{ status: 'off' | 'loading' | 'error' } | { status: 'ready'; records: Readonly<Record<string, ConsentRecord>> }>(
    { status: enabled ? 'loading' : 'off' })
  const [attempt, setAttempt] = useState(0)
  const [pending, setPending] = useState<string | null>(null)
  const [error, setError] = useState('')
  // The tab can close while a change is in flight: its answer then has nobody to tell.
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    if (!enabled) return
    let alive = true
    void port.load()
      .then(records => { if (alive) setLoad({ status: 'ready', records: Object.fromEntries(records.map(record => [record.code, record])) }) })
      .catch(reason => { if (alive) setLoad({ status: consentsUnsupported(reason) ? 'off' : 'error' }) })
    return () => { alive = false }
  }, [enabled, port, attempt])

  const retry = useCallback(() => { setLoad({ status: 'loading' }); setAttempt(value => value + 1) }, [])
  const toggle = useCallback((term: ConsentTerm, agreed: boolean) => {
    if (term.required || pending) return
    const current = load.status === 'ready' ? load.records[term.code] : undefined
    // 57 requires 56's latestTermVersionId when agreeing (otherwise 400 INVALID_REQUEST).
    const versionId = current?.latestTermVersionId ?? term.termVersionId
    setPending(term.code)
    setError('')
    port.set(term.code, agreed, versionId)
      .then(record => {
        if (!mounted.current) return
        setLoad(previous => {
          if (previous.status !== 'ready') return previous
          const prev = previous.records[term.code]
          const merged: ConsentRecord = prev?.latestTermVersionId !== undefined && record.latestTermVersionId === undefined
            ? { ...record, latestTermVersionId: prev.latestTermVersionId }
            : record
          return { status: 'ready', records: { ...previous.records, [term.code]: merged } }
        })
      })
      .catch(() => { if (mounted.current) setError('동의 상태를 바꾸지 못했어요. 잠시 뒤 다시 시도해 주세요.') })
      .finally(() => { if (mounted.current) setPending(null) })
  }, [load, port, pending])

  if (load.status === 'ready') return { status: 'ready', records: load.records, pending, error, toggle }
  if (load.status === 'error') return { status: 'error', retry }
  return { status: load.status }
}
