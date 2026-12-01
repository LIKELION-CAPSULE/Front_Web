import { parseCameraBackground, type CameraBackgroundId } from './camera-backgrounds.ts'

/*
 * The call dock's 「배경」 button (user decision 2026-12-01): the same choice as the settings' 「내 화면 배경」, one value
 * (`settings.cameraBackground`, saved by `updateSettings`), picked without opening the settings. The button is on the
 * dock whenever this browser can run a virtual background; with the camera off the choice is kept and shows once the
 * camera is on (no line says so: user decision 2026-12-01).
 */

/** The button's hover tooltip (user decision 2026-12-01): the same name whatever the camera or the choice. */
export const CAMERA_BACKGROUND_TOOLTIP = '내 배경 설정'

export type CameraBackgroundMenu = {
  /** Without virtual background support (no Worker / OffscreenCanvas) there is no button at all. */
  visible: boolean
}

export function cameraBackgroundMenu({ supported }: { supported: boolean }): CameraBackgroundMenu {
  return { visible: supported }
}

/** What choosing an option saves: the same patch the settings panel sends (anything unknown means 「없음」). */
export function cameraBackgroundPatch(choice: unknown): { cameraBackground: CameraBackgroundId } {
  return { cameraBackground: parseCameraBackground(choice) }
}
