import { useCallback, useEffect, useState, type SyntheticEvent } from 'react'

/** The longest a world's window waits for its pictures: past it the window shows what it has (a slow or failed one). */
export const WORLD_SCENE_WAIT_MS = 4000

/** What a picture of the scene gets so the window knows when it is loaded and decoded. */
export type WorldScenePictureProps = {
  ref: (element: HTMLImageElement | null) => void
  onLoad: (event: SyntheticEvent<HTMLImageElement>) => void
  onError: (event: SyntheticEvent<HTMLImageElement>) => void
}

/**
 * A world's window shows its pictures — the background and the mate — in the same frame, never the background first
 * and the mate a moment later (2026-12-01 feedback). Both are mounted at once but kept invisible; `ready` turns true
 * when every one of the `count` pictures has loaded *and* decoded (or failed, or `WORLD_SCENE_WAIT_MS` passed), and the
 * window then shows them together. This follows the real elements, not a "fetched" list: a picture that is cached can
 * still be revalidated by a new element (a dev server, a CDN), and only the element knows when it can paint.
 * Spread `picture` on each picture element.
 */
export function useWorldScene(count: number): { ready: boolean; picture: WorldScenePictureProps } {
  const [settled, setSettled] = useState(0)
  const [timedOut, setTimedOut] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setTimedOut(true), WORLD_SCENE_WAIT_MS)
    return () => window.clearTimeout(timer)
  }, [])
  const settle = useCallback((image: HTMLImageElement) => {
    if (image.dataset.sceneSettled) return
    image.dataset.sceneSettled = '1'
    const done = () => setSettled((value) => value + 1)
    // `decode()` finishes the work the first paint would otherwise do; a failure there is not a failed picture.
    if (image.complete && image.naturalWidth > 0 && typeof image.decode === 'function') image.decode().then(done, done)
    else done()
  }, [])
  const picture: WorldScenePictureProps = {
    ref: (element) => { if (element?.complete) settle(element) },
    onLoad: (event) => settle(event.currentTarget),
    onError: (event) => settle(event.currentTarget),
  }
  return { ready: count === 0 || settled >= count || timedOut, picture }
}
