import { useId } from 'react'
import { cameraBackgroundMenu, cameraBackgroundPatch } from '../camera-background-menu'
import type { CameraBackgroundId } from '../camera-backgrounds'
import { CameraBackgroundPicker } from './CameraBackgroundPicker'

/**
 * The call dock's 「배경」 panel: the settings' picker (same radios, same value) with a title and one line saying when
 * the choice shows. A choice applies at once and the panel stays open to try the next (Esc or a press outside closes).
 */
export function CameraBackgroundMenu({ value, cameraOn, onChange }: {
  value: CameraBackgroundId
  cameraOn: boolean
  onChange: (patch: { cameraBackground: CameraBackgroundId }) => void
}) {
  const id = useId()
  const menu = cameraBackgroundMenu({ cameraOn, supported: true })
  return (
    <div className="call-background-panel">
      <p id={`${id}-title`} className="call-background-title">내 화면 배경</p>
      <CameraBackgroundPicker labelledBy={`${id}-title`} describedBy={`${id}-note`} value={value} onChange={(choice) => onChange(cameraBackgroundPatch(choice))} />
      <p id={`${id}-note`} className="call-background-note">{menu.note}</p>
    </div>
  )
}
