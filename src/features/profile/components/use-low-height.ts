import { useSyncExternalStore } from 'react'

/**
 * The dialog is `min(760px, 90dvh)` tall (account-settings.css): below ~600px (a viewport under 667px) the vertical arc
 * has too little height, so the stills go back to one row under the stage.
 */
const LOW_HEIGHT = '(max-height: 666px)'
function subscribeLowHeight(onChange: () => void) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  const media = window.matchMedia(LOW_HEIGHT)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}
export const useLowHeight = () => useSyncExternalStore(
  subscribeLowHeight,
  () => typeof window.matchMedia === 'function' && window.matchMedia(LOW_HEIGHT).matches,
  () => false,
)
