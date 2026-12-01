/*
 * The 「내 배경」 of the call screen's 「나」 tile (user decisions 2026-12-01): none, blur or one of three pictures. With the
 * camera on it is a virtual background behind the person; with the camera off it is the backdrop behind the user's
 * avatar (mates/self-tile.ts `selfAvatarBackdrop`). A connection setting (connection-preferences.ts `cameraBackground`:
 * this browser, per account, never sent to the server). Made in the browser only: frames and person masks never leave
 * the device (segmentation-client.ts).
 */

export const CAMERA_BACKGROUND_IDS = ['none', 'blur', 'classroom-sunset', 'library-rainy-night', 'study-room-night-city'] as const
export type CameraBackgroundId = (typeof CAMERA_BACKGROUND_IDS)[number]
export const DEFAULT_CAMERA_BACKGROUND: CameraBackgroundId = 'none'

export type CameraBackgroundChoice = { id: CameraBackgroundId; label: string; kind: 'none' | 'blur' | 'image' }

/** The settings picker, in order. Picture provenance: src/assets/camera-backgrounds/README.md. */
export const CAMERA_BACKGROUND_CHOICES: readonly CameraBackgroundChoice[] = [
  { id: 'none', label: '없음', kind: 'none' },
  { id: 'blur', label: '흐림', kind: 'blur' },
  { id: 'classroom-sunset', label: '노을 교실', kind: 'image' },
  { id: 'library-rainy-night', label: '비 오는 도서관', kind: 'image' },
  { id: 'study-room-night-city', label: '야경 공부방', kind: 'image' },
]

/** The picture of each image background; `null` = drawn from the camera itself (blur) or no background at all. */
export const CAMERA_BACKGROUND_IMAGES: Readonly<Record<CameraBackgroundId, string | null>> = {
  none: null,
  blur: null,
  'classroom-sunset': new URL('../../assets/camera-backgrounds/classroom-sunset-v1.webp', import.meta.url).href,
  'library-rainy-night': new URL('../../assets/camera-backgrounds/library-rainy-night-v1.webp', import.meta.url).href,
  'study-room-night-city': new URL('../../assets/camera-backgrounds/study-room-night-city-v1.webp', import.meta.url).href,
}

/** Saved values from other builds (a removed picture, anything unknown) fall back to no background. */
export function parseCameraBackground(value: unknown): CameraBackgroundId {
  return typeof value === 'string' && (CAMERA_BACKGROUND_IDS as readonly string[]).includes(value) ? (value as CameraBackgroundId) : DEFAULT_CAMERA_BACKGROUND
}

/** The one line shown after a background turned itself off (load failure, worker error, or too slow). */
export const CAMERA_BACKGROUND_FALLBACK_NOTICE = '배경을 처리하기 어려워 「없음」으로 바꿨어요'

/**
 * A virtual background needs a module Worker, OffscreenCanvas and createImageBitmap (MediaPipe uploads frames through
 * WebGL in the worker; the worker checks WebGL itself and reports a failure).
 */
export function virtualBackgroundSupported(scope: typeof globalThis = globalThis) {
  return typeof scope.Worker === 'function' && typeof scope.OffscreenCanvas === 'function' && typeof scope.createImageBitmap === 'function'
}
