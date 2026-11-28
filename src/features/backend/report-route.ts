/**
 * A report exists only after settlement; an authenticated return URL can still point at an ongoing study (to it).
 * A missing one (404) stays on its address and shows the 404 screen (useServerReport `missing`).
 */
export function reportDestination({ sessionId, hasRecord, activeSessionId, summarySessionId }: {
  sessionId?: string
  hasRecord: boolean
  activeSessionId?: string
  summarySessionId?: number
}): string | null {
  if (hasRecord || !sessionId) return null
  if (activeSessionId === sessionId) return `/study/${sessionId}`
  if (summarySessionId !== undefined && String(summarySessionId) === sessionId) return `/study/${sessionId}?resume=1`
  return null
}
