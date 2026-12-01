import { useId } from 'react'
import { cameraBackgroundPatch } from '../camera-background-menu'
import type { CameraBackgroundId } from '../camera-backgrounds'
import { CameraBackgroundPicker } from './CameraBackgroundPicker'

/**
 * The call dock's 「배경」 panel: the settings' picker (same radios, same value) with a title. A choice applies at once and the panel stays open to try the next (Esc or a press outside closes).
 */
export function CameraBackgroundMenu({ value, onChange }: {
  value: CameraBackgroundId
  onChange: (patch: { cameraBackground: CameraBackgroundId }) => void
}) {
  const id = useId()
  return (
    <div className="call-background-panel">
      <p id={`${id}-title`} className="call-background-title">내 화면 배경</p>
      <CameraBackgroundPicker labelledBy={`${id}-title`} value={value} onChange={(choice) => onChange(cameraBackgroundPatch(choice))} />
    </div>
  )
}
