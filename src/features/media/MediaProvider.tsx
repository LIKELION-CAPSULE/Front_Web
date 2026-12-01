import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { useLocation } from 'react-router'
import { useDemo } from '@/features/demo/demo-context'
import { getMateRoom } from '@/features/mates/mate-rooms'
import { DeviceController } from './device-controller'
import { readDevicePreferences, saveDevicePreferences } from './device-preferences'
import { MediaContext } from './media-context'
import { BehaviorMonitor } from './behavior-monitor'
import { FACE_INTERVAL_MS, GESTURE_INTERVAL_MS, OBSERVATION_PUBLISH_MS, PHONE_INTERVAL_MS, PREPARE_FACE_INTERVAL_MS } from './behavior-constants'
import type { Observation, VisionMessage, VisionStatus, VisionTask } from './types'
import { useFaceFocus } from './use-face-focus'
import { isSessionSurface } from '@/features/mates/session-surface'
import { connectionInterval, isConnectionVisible } from '@/features/mates/document-pip'

/** Scheduler resolution; each model runs when its own interval is due. */
const TICK_MS = 1000 / 30

export function MediaProvider({ children }: { children: ReactNode }) {
  const [controller] = useState(() => {
    let selected
    try { selected = readDevicePreferences(localStorage) } catch { /* In-memory defaults. */ }
    return new DeviceController(navigator.mediaDevices?.getUserMedia ? constraints => navigator.mediaDevices.getUserMedia(constraints) : null, selected)
  })
  const devices = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  const selectedDevices = useSyncExternalStore(controller.subscribe, controller.getSelection)
  useEffect(() => { try { saveDevicePreferences(localStorage, selectedDevices) } catch { /* Storage unavailable. */ } }, [selectedDevices])
  const [vision, setVision] = useState<VisionStatus | null>(null)
  const observationRef = useRef<Observation | null>(null)
  const [attempt, setAttempt] = useState(0)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [behavior] = useState(() => new BehaviorMonitor())
  const detectionMode = useRef<'off' | 'distraction' | 'study'>('off')
  const { pathname } = useLocation()
  const { state, dispatch } = useDemo()
  const allowed = state.profile.loggedIn && !!state.activeSession &&
    !!getMateRoom(state.activeSession.roomId) && isSessionSurface(pathname, state.activeSession)
  const stream = allowed ? devices.camera.stream : null
  const monitoring = allowed && state.activeSession?.phase === 'study' && state.activeSession.runningSince !== null
  const availableVision = stream && monitoring ? vision : null
  const visionReadyRef = useRef(false)
  useEffect(() => {
    visionReadyRef.current = availableVision?.status === 'ready'
    if (!visionReadyRef.current) observationRef.current = null
  }, [availableVision])
  const focusEnabled = !!state.activeSession && isSessionSurface(pathname, state.activeSession) &&
    state.activeSession.phase === 'study' && state.activeSession.runningSince !== null &&
    !!stream && availableVision?.status === 'ready'
  const { observe: observeFocus, flushFocus } = useFaceFocus({ session: state.activeSession, enabled: focusEnabled, dispatch })
  const getObservation = useCallback(() => (visionReadyRef.current ? observationRef.current : null), [])
  const retryVision = useCallback(() => setAttempt((value) => value + 1), [])
  // Behavior rules run while the session is active on /connect/:mateId (face + phone distraction) or legacy /study/:id.
  const nextDetectionMode: 'off' | 'distraction' | 'study' = !monitoring || !state.activeSession
    ? 'off'
    : !state.activeSession.mateId && pathname === `/study/${state.activeSession.id}`
      ? 'study'
      : isSessionSurface(pathname, state.activeSession)
        ? 'distraction'
        : 'off'

  useEffect(() => {
    // A ref keeps the worker alive from the prepare screen into the active call/study screen.
    detectionMode.current = nextDetectionMode
    if (nextDetectionMode === 'off') behavior.reset()
  }, [nextDetectionMode, behavior])

  useEffect(() => {
    if (!allowed) controller.stop()
  }, [allowed, controller])
  useEffect(() => () => controller.stop(), [controller])
  useEffect(() => {
    const video = videoRef.current
    if (!stream || !video || !monitoring) return
    let active = true, busy = false, ready = false, sentAt = 0, startupTimeout = 0, publishedAt = -Infinity
    const ranAt: Record<VisionTask, number> = { face: -Infinity, gesture: -Infinity, phone: -Infinity }
    const unavailable = new Set<VisionTask>()
    let worker: Worker | null = null
    video.srcObject = stream
    const setObservationValue = (next: Observation | null) => {
      observationRef.current = next
      observeFocus(next)
    }
    const closeWorker = (target: Worker | null) => {
      if (!target) return
      try { target.postMessage({ type: 'close' }) } catch { /* Already closed. */ }
      window.setTimeout(() => target.terminate(), 1000)
    }
    const reset = () => { setObservationValue(null); setVision({ status: 'loading' }) }
    queueMicrotask(() => { if (active) reset() })
    const fail = (message?: unknown) => {
      if (!active) return
      ready = false
      busy = false
      clearTimeout(startupTimeout)
      closeWorker(worker)
      worker = null
      setObservationValue(null)
      behavior.reset()
      setVision({ status: 'error', error: typeof message === 'string' ? message : '감지를 시작하지 못했어요. 다시 시도해 주세요.' })
    }
    try {
      startupTimeout = window.setTimeout(fail, 60000)
      worker = new Worker(new URL('./vision.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (event: MessageEvent<VisionMessage>) => {
        if (!active) return
        if (event.data.type === 'status') {
          if (event.data.value.status !== 'loading') clearTimeout(startupTimeout)
          if (event.data.value.status === 'error') { fail(event.data.value.error); return }
          ready = event.data.value.status === 'ready'
          visionReadyRef.current = ready
          setVision(event.data.value)
          if (!ready) setObservationValue(null)
        } else if (event.data.type === 'task-error') {
          unavailable.add(event.data.task)
        } else {
          busy = false
          if (!isConnectionVisible()) return
          const { at, face, hand, phoneScore } = event.data.value
          if (face && at - publishedAt >= OBSERVATION_PUBLISH_MS - TICK_MS / 2) {
            publishedAt = at
            setObservationValue({ at, faceCount: face.faceCount, faceBox: face.faceBox })
          }
          if (detectionMode.current !== 'off') behavior.observe({ face: face?.signal, hand, phoneScore }, at)
        }
      }
      worker.onerror = fail
      worker.onmessageerror = fail
      worker.postMessage({ type: 'init', baseUrl: new URL(import.meta.env.BASE_URL, location.href).href })
      void video.play().catch(fail)
    } catch { fail() }
    const stopTimer = connectionInterval(() => {
      if (busy && performance.now() - sentAt > 15000) { fail(); return }
      if (!active || !worker || !ready || busy || !isConnectionVisible() || video.readyState < 2) return
      const now = performance.now()
      const intervals: Partial<Record<VisionTask, number>> = detectionMode.current === 'study'
        ? { face: FACE_INTERVAL_MS, gesture: GESTURE_INTERVAL_MS, phone: PHONE_INTERVAL_MS }
        : detectionMode.current === 'distraction'
          ? { face: FACE_INTERVAL_MS, phone: PHONE_INTERVAL_MS }
          : { face: PREPARE_FACE_INTERVAL_MS }
      const tasks = (Object.keys(intervals) as VisionTask[]).filter((task) =>
        !unavailable.has(task) && now - ranAt[task] >= intervals[task]! - TICK_MS / 2)
      if (!tasks.length) return
      for (const task of tasks) ranAt[task] = now
      busy = true
      sentAt = now
      void createImageBitmap(video).then((frame) => {
        if (!active || !worker || !isConnectionVisible()) { frame.close(); busy = false; return }
        worker.postMessage({ type: 'frame', frame, at: performance.now(), tasks }, [frame])
      }).catch(fail)
    }, TICK_MS)
    const visibility = () => { if (!isConnectionVisible()) { setObservationValue(null); behavior.reset() } }
    document.addEventListener('visibilitychange', visibility)
    return () => {
      active = false
      stopTimer()
      clearTimeout(startupTimeout)
      document.removeEventListener('visibilitychange', visibility)
      closeWorker(worker)
      observationRef.current = null
      behavior.reset()
      video.pause()
      video.srcObject = null
    }
  }, [stream, monitoring, attempt, behavior, observeFocus])
  const contextValue = useMemo(() => ({
    devices, selectedDevices, controller, vision: availableVision,
    getObservation, flushFocus, behavior, retryVision,
  }), [devices, selectedDevices, controller, availableVision, getObservation, flushFocus, behavior, retryVision])
  return (
    <MediaContext value={contextValue}>
      <video ref={videoRef} muted playsInline aria-hidden="true" className="hidden" />
      {children}
    </MediaContext>
  )
}
