import { CAMERA_BACKGROUND_CHOICES, parseCameraBackground, type CameraBackgroundId } from './camera-backgrounds.ts'

/*
 * The call dock's 「배경」 button (user decision 2026-12-01): the same choice as the settings' 「내 화면 배경」, one value
 * (`settings.cameraBackground`, saved by `updateSettings`), picked without opening the settings. The button is on the
 * dock whenever this browser can run a virtual background; with the camera off the choice is kept and the panel says
 * it shows once the camera is on.
 */

export const BACKGROUND_NOTE_CAMERA_OFF = '카메라를 켜면 배경이 적용돼요'
export const BACKGROUND_NOTE_CAMERA_ON = '흐림과 그림 배경은 이 기기 안에서만 만들어요'

export type CameraBackgroundMenu = {
  /** Without virtual background support (no Worker / OffscreenCanvas) there is no button at all. */
  visible: boolean
  note: string
}

export function cameraBackgroundMenu({ cameraOn, supported }: { cameraOn: boolean; supported: boolean }): CameraBackgroundMenu {
  return {
    visible: supported,
    note: cameraOn ? BACKGROUND_NOTE_CAMERA_ON : BACKGROUND_NOTE_CAMERA_OFF,
  }
}

/** What choosing an option saves: the same patch the settings panel sends (anything unknown means 「없음」). */
export function cameraBackgroundPatch(choice: unknown): { cameraBackground: CameraBackgroundId } {
  return { cameraBackground: parseCameraBackground(choice) }
}

/** The button's tooltip: where the choice stands, and when it will show. */
export function cameraBackgroundTooltip({ value, cameraOn }: { value: CameraBackgroundId; cameraOn: boolean }): string {
  const name = CAMERA_BACKGROUND_CHOICES.find((choice) => choice.id === value)?.label ?? '없음'
  return cameraOn ? `배경 · ${name}` : `배경 · ${name} · 카메라를 켜면 적용돼요`
}
