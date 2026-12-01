import { parseCameraBackground, type CameraBackgroundId } from './camera-backgrounds.ts'

/*
 * The call dock's 「배경」 button (user decisions 2026-12-01): the same choice as the settings' 「내 화면 배경」, one value
 * (`settings.cameraBackground`, saved by `updateSettings`), picked without opening the settings. Always on the dock and
 * always usable: with the camera on the choice is the virtual background, with it off the backdrop behind the avatar
 * (mates/self-tile.ts). No line says where it shows; the button shows as on while anything other than 「없음」 is chosen.
 */

/** The button's hover tooltip (user decision 2026-12-01): the same name whatever the camera or the choice. */
export const CAMERA_BACKGROUND_TOOLTIP = '내 배경 설정'

export type CameraBackgroundMenu = {
  /** The button shows as on (anything but 「없음」). */
  active: boolean
}

export function cameraBackgroundMenu({ value }: { value: CameraBackgroundId }): CameraBackgroundMenu {
  return { active: value !== 'none' }
}

/** What choosing an option saves: the same patch the settings panel sends (anything unknown means 「없음」). */
export function cameraBackgroundPatch(choice: unknown): { cameraBackground: CameraBackgroundId } {
  return { cameraBackground: parseCameraBackground(choice) }
}
