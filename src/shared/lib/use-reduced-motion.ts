import { useSyncExternalStore } from 'react'

const query = '(prefers-reduced-motion: reduce)'
let sharedMedia: MediaQueryList | null = null
const listeners = new Set<() => void>()
const notifyAll = () => { for (const listener of listeners) listener() }

function getMedia(): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null
  if (!sharedMedia) {
    sharedMedia = window.matchMedia(query)
    sharedMedia.addEventListener('change', notifyAll)
  }
  return sharedMedia
}

const subscribe = (notify: () => void) => {
  getMedia()
  listeners.add(notify)
  return () => { listeners.delete(notify) }
}
export const useReducedMotion = () => useSyncExternalStore(subscribe, () => getMedia()?.matches ?? false, () => true)
