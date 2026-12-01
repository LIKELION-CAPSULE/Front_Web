import { useId } from 'react'
import { cameraBackgroundPatch, selfViewPatch } from '../camera-background-menu'
import type { CameraBackgroundId } from '../camera-backgrounds'
import { SELF_VIEW_CHOICES, selfViewShown, type SelfViewChoice } from '@/features/mates/self-tile'
import { CameraBackgroundPicker } from './CameraBackgroundPicker'

/**
 * The call dock's 「내 화면」 panel (camera-background-menu.ts): 「보이는 모습」 [내 모습 | 아바타] over the settings'
 * background picker (same radios, same value). A choice applies at once and the panel stays open to try the next (Esc
 * or a press outside closes). With the camera off 「보이는 모습」 shows 「아바타」 and cannot be changed.
 */
export function CameraBackgroundMenu({ value, selfView, cameraOn, onChange }: {
  value: CameraBackgroundId
  selfView: SelfViewChoice
  cameraOn: boolean
  onChange: (patch: { cameraBackground: CameraBackgroundId } | { selfView: SelfViewChoice }) => void
}) {
  const id = useId()
  const shown = selfViewShown({ cameraOn, choice: selfView })
  // Camera off, the choice is fixed: the hover text says why (no visible line, 2026-12-01; a screen reader hears the sr-only one).
  const offHint = cameraOn ? undefined : '카메라가 꺼져 있으면 아바타로 보여요'
  return (
    <div className="call-background-panel">
      <p id={`${id}-view`} className="call-background-title">보이는 모습</p>
      <div className="call-self-view-segment" role="radiogroup" aria-labelledby={`${id}-view`} aria-describedby={cameraOn ? undefined : `${id}-view-off`} title={offHint}>
        {SELF_VIEW_CHOICES.map((choice) => (
          <label key={choice.value} className="call-self-view-option" title={offHint}>
            <input
              type="radio"
              name={`${id}-view`}
              value={choice.value}
              checked={shown === choice.value}
              disabled={!cameraOn}
              onChange={() => onChange(selfViewPatch(choice.value))}
              className="sr-only"
            />
            <span>{choice.label}</span>
          </label>
        ))}
      </div>
      {!cameraOn && <span id={`${id}-view-off`} className="sr-only">카메라가 꺼져 있으면 아바타로 보여요</span>}
      <p id={`${id}-title`} className="call-background-title">내 화면 배경</p>
      <CameraBackgroundPicker labelledBy={`${id}-title`} value={value} onChange={(choice) => onChange(cameraBackgroundPatch(choice))} />
    </div>
  )
}
