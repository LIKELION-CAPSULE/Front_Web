import { createContext, useContext } from 'react'
import type { DeviceController, DeviceSelection } from './device-controller'
import type { BehaviorMonitor } from './behavior-monitor'
import type { MediaSnapshot, Observation, VisionStatus } from './types'

export const MediaContext = createContext<{
  devices: MediaSnapshot
  selectedDevices: DeviceSelection
  controller: DeviceController
  vision: VisionStatus | null
  /** Latest face observation (imperative getter so 5 Hz vision frames never re-render the page tree). */
  getObservation: () => Observation | null
  retryVision: () => void
  flushFocus: () => void
  /** Study-time behavior detections (away, drowsy, …); empty outside a running study session. */
  behavior: BehaviorMonitor
} | null>(null)

export function useMedia() {
  const value = useContext(MediaContext)
  if (!value) throw new Error('useMedia requires MediaProvider')
  return value
}
