import { parseCameraBackground, type CameraBackgroundId } from './camera-backgrounds.ts'
import { parseSelfView, type SelfViewChoice } from '../mates/self-tile.ts'

/*
 * The call dock's 「내 화면」 button (user decisions 2026-12-01), next to the camera: one panel for how the 「나」 tile
 * shows me, picked without opening the settings.
 * - 「보이는 모습」 [내 모습 | 아바타] (`settings.selfView`, browser only): with the camera on, the camera or the avatar
 *   (idling; it does not follow my face, mates/self-tile.ts). With the camera off it shows 「아바타」, disabled (the choice is kept).
 * - 「내 화면 배경」: the same choice as the settings' 「내 화면 배경」 (`settings.cameraBackground`): with the camera
 *   shown the virtual background, with the avatar the backdrop behind it.
 * Both are saved by `updateSettings`. Always on the dock and always usable. No line says where things show; the button
 * shows as on while anything other than the defaults (「없음」, 「내 모습」) is chosen.
 */

/** The button's hover tooltip (user decision 2026-12-01): the same name whatever the camera or the choice. */
export const CAMERA_BACKGROUND_TOOLTIP = '내 화면 설정'

export type CameraBackgroundMenu = {
  /** The button shows as on (a background other than 「없음」, or 「아바타」 chosen). */
  active: boolean
}

export function cameraBackgroundMenu({ value, selfView = 'camera' }: { value: CameraBackgroundId; selfView?: SelfViewChoice }): CameraBackgroundMenu {
  return { active: value !== 'none' || selfView === 'avatar' }
}

/** What choosing an option saves: the same patch the settings panel sends (anything unknown means 「없음」). */
export function cameraBackgroundPatch(choice: unknown): { cameraBackground: CameraBackgroundId } {
  return { cameraBackground: parseCameraBackground(choice) }
}

/** What choosing 「보이는 모습」 saves (anything unknown means 「내 모습」). */
export function selfViewPatch(choice: unknown): { selfView: SelfViewChoice } {
  return { selfView: parseSelfView(choice) }
}
