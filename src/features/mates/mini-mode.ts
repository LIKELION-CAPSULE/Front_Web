import { pipSupported } from './document-pip'
import { videoPipChosen, videoPipEnvironment } from './video-pip'

/**
 * Which 미니 모드 this browser has: `document` — Document PiP, the call screen made small and usable (Chrome · Edge ·
 * Firefox 151+); `video` — Safari's 미니 모드(보기 전용), a picture of the call in a video PiP window (video-pip.ts);
 * `none` — neither (PIP_UNSUPPORTED).
 */
export type MiniModeKind = 'document' | 'video' | 'none'

export function miniModeKind(source: Window | undefined = typeof window === 'undefined' ? undefined : window): MiniModeKind {
  if (!source) return 'none'
  if (pipSupported(source)) return 'document'
  return videoPipChosen(videoPipEnvironment(source)) ? 'video' : 'none'
}
