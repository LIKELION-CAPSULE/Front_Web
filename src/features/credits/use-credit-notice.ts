import { useCallback, useEffect, useState } from 'react'

/** How long a credit notice (credit-gate.ts) stays: a line to read in passing, not a card to dismiss. */
export const CREDIT_NOTICE_MS = 3000

/**
 * One short notice that goes by itself after ~3 s. Showing it again (even the same words) starts the time over, and
 * the key changes so the live region says it again.
 */
export function useCreditNotice() {
  const [notice, setNotice] = useState<{ key: number; text: string } | null>(null)
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), CREDIT_NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice])
  const show = useCallback((text: string) => setNotice(current => ({ key: (current?.key ?? 0) + 1, text })), [])
  const hide = useCallback(() => setNotice(null), [])
  return { notice, show, hide }
}
