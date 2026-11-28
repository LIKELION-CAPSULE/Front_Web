import { canPrefetchModels } from '../live2d/model-prefetch.ts'

/**
 * Whether the 404 scene may run in realtime (three.js); otherwise its still image stays and the 3D chunk is never
 * requested. No under reduced motion, without WebGL2, and on the devices and connections where the app does not
 * prefetch Live2D models either (data saver, 2g, < 4 GB memory, < 4 cores: `canPrefetchModels`).
 * QA: `?live=0` never, `?live=1` skips the device checks (reduced motion still wins). Browser only.
 */
export function notFoundSceneCanAnimate(): boolean {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false
  const query = new URLSearchParams(window.location.search).get('live')
  if (query === '0') return false
  if (query !== '1' && !canPrefetchModels()) return false
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (!gl) return false
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  } catch { return false }
  return true
}
