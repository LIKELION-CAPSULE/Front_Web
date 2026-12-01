import { createContext, useContext } from 'react'
import type { DeviceController, DeviceSelection } from './device-controller'
import type { BehaviorMonitor } from './behavior-monitor'
import type { FaceTracking } from './face-tracking'
import type { MediaSnapshot, Observation, VisionStatus } from './types'

export const MediaContext = createContext<{
  devices: MediaSnapshot
  selectedDevices: DeviceSelection
  controller: DeviceController
  vision: VisionStatus | null
  observation: Observation | null
  retryVision: () => void
  flushFocus: () => void
  /** Study-time behavior detections (away, drowsy, …); empty outside a running study session. */
  behavior: BehaviorMonitor
  /** The face's pose for the 「나」 avatar to follow (camera on); following starts the detector. */
  faceTracking: FaceTracking
} | null>(null)

export function useMedia() {
  const value = useContext(MediaContext)
  if (!value) throw new Error('useMedia requires MediaProvider')
  return value
}
