import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import type { Dispatch } from 'react'
import type { ActiveSession, FocusTotals } from '../demo/types'
import { sessionStudySeconds } from '../session/connection-time'
import type { ConnectionAction } from '../backend/beta-reducer'
import { normalizeFocusTotals } from '../session/focus'
import { FaceFocusTracker, MAX_FACE_SAMPLE_GAP_MS } from './face-focus-tracker'
import type { Observation } from './types'
import { isConnectionVisible } from '@/features/mates/document-pip'

export function useFaceFocus({ session, enabled, dispatch }: {
  session: ActiveSession | null
  enabled: boolean
  dispatch: Dispatch<ConnectionAction>
}) {
  const trackerRef = useRef<FaceFocusTracker | null>(null)
  const published = useRef<FocusTotals | null>(null)
  const latest = useRef({ session, enabled })
  const publish = useCallback(() => {
    const tracker = trackerRef.current
    if (!tracker) return
    const totals = tracker.getTotals()
    const last = published.current
    if (last && last.observedMs === totals.observedMs && last.focusedMs === totals.focusedMs && last.returns === totals.returns) return
    published.current = totals
    dispatch({ type: 'FACE_FOCUS', sessionId: tracker.sessionId, totals, now: Date.now() })
  }, [dispatch])

  const observe = useCallback((observation: Observation | null) => {
    const { session: active, enabled: activeEnabled } = latest.current
    const tracker = trackerRef.current
    if (!active || !tracker) return
    if (!activeEnabled || !observation || !isConnectionVisible()) {
      if (active.phase === 'break') tracker.close(performance.now(), active.studySeconds * 1000)
      else tracker.interrupt()
      publish()
      return
    }
    const epoch = performance.timeOrigin + observation.at
    if (performance.now() - observation.at > MAX_FACE_SAMPLE_GAP_MS || epoch < active.startedAt) {
      tracker.interrupt()
      return
    }
    tracker.observe(observation.at, sessionStudySeconds(active, epoch) * 1000, observation.faceCount > 0)
  }, [publish])

  useLayoutEffect(() => {
    latest.current = { session, enabled }
    if (!session) { trackerRef.current = null; published.current = null; return }
    if (trackerRef.current?.sessionId !== session.id) {
      const initial = normalizeFocusTotals(session.focus)
      // Measure all actual study time, including overtime; the session helper excludes rests.
      trackerRef.current = new FaceFocusTracker(session.id, Number.POSITIVE_INFINITY, initial)
      published.current = initial
    }
    if (!enabled || !isConnectionVisible()) {
      if (session.phase === 'break') trackerRef.current.close(performance.now(), session.studySeconds * 1000)
      else trackerRef.current.interrupt()
      publish()
    }
  }, [session, enabled, publish])

  useEffect(() => {
    if (!enabled) return
    const interval = window.setInterval(publish, 1000)
    const hidden = () => {
      if (!isConnectionVisible()) { trackerRef.current?.interrupt(); publish() }
    }
    document.addEventListener('visibilitychange', hidden)
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', hidden) }
  }, [enabled, publish])

  const flushFocus = useCallback(() => {
    const { session: active, enabled: activeEnabled } = latest.current
    if (active && activeEnabled && isConnectionVisible() && trackerRef.current?.sessionId === active.id)
      trackerRef.current.close(performance.now(), sessionStudySeconds(active, Date.now()) * 1000)
    publish()
  }, [publish])

  return { observe, flushFocus }
}
