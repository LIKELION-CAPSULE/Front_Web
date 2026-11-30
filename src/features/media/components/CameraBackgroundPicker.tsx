import { useId } from 'react'
import { Icon } from '@/shared/ui/Icon'
import { CAMERA_BACKGROUND_CHOICES, CAMERA_BACKGROUND_IMAGES, type CameraBackgroundId } from '../camera-backgrounds'

/**
 * How the 「나」 tile shows the camera (settings 「마이크 · 카메라」): 없음 · 흐림 · three pictures. Native radios give
 * arrow-key selection; a change applies to the tile at once. `backgroundsDisabled` keeps only 「없음」 selectable.
 */
export function CameraBackgroundPicker({ value, onChange, labelledBy, describedBy, backgroundsDisabled = false }: {
  value: CameraBackgroundId
  onChange: (choice: CameraBackgroundId) => void
  labelledBy: string
  describedBy?: string
  backgroundsDisabled?: boolean
}) {
  const name = useId()
  return (
    <div className="self-view-picker" role="radiogroup" aria-labelledby={labelledBy} aria-describedby={describedBy}>
      {CAMERA_BACKGROUND_CHOICES.map((choice) => {
        const image = CAMERA_BACKGROUND_IMAGES[choice.id]
        return (
          <label key={choice.id} className="self-view-option">
            <input
              type="radio"
              name={name}
              value={choice.id}
              checked={value === choice.id}
              disabled={backgroundsDisabled && choice.kind !== 'none'}
              onChange={() => onChange(choice.id)}
              className="sr-only"
            />
            <span className="self-view-thumb" data-kind={choice.kind} aria-hidden="true">
              {image ? <img src={image} alt="" loading="lazy" decoding="async" /> : <Icon name={choice.kind === 'none' ? 'ban' : 'droplet'} size={18} />}
            </span>
            <span className="self-view-label">{choice.label}</span>
          </label>
        )
      })}
    </div>
  )
}
