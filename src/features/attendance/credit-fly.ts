import { COIN_COUNT, COIN_FRAME_MS, COIN_FLIGHT_FRAMES, FIRST_ARRIVAL_MS, FLIGHT_END_MS, coinFrames, type Point } from './credit-fly-frames'
import { appZoom, toCss } from '@/shared/lib/app-zoom'
import { creditTarget } from './credit-reward'

/** A rect's centre in CSS px: rects are screen px, the overlay's transforms are CSS px (wide-window zoom, app-zoom.ts). */
const center = (rect: DOMRect, zoom: number): Point => ({
  x: toCss(rect.left + rect.width / 2, zoom),
  y: toCss(rect.top + rect.height / 2, zoom),
})

/**
 * Flies a few coins from `origin` (the coin in the check-in button, its rect taken before the button changes) to the
 * header's credit chip, a frame every 100 ms. Resolves when the first coin reaches the chip (the caller lands the
 * reward then: the chip counts up and bounces); the overlay goes when the last one has landed. Resolves at once, with
 * nothing drawn, without a chip on screen (the tour) or when `reduced` (the number only changes).
 * Always resolves: it is timer-driven, never waiting on an animation event.
 */
export function flyCreditCoins({ origin, source, reduced }: { origin: DOMRect; source: Element | null; reduced: boolean }): Promise<void> {
  const target = creditTarget()
  if (reduced || !target || typeof document === 'undefined') return Promise.resolve()
  const zoom = appZoom()
  const from = center(origin, zoom)
  const to = center(target.getBoundingClientRect(), zoom)
  const layer = document.createElement('div')
  layer.setAttribute('aria-hidden', 'true')
  layer.className = 'credit-fly-layer'
  const animations: Animation[] = []
  for (let index = 0; index < COIN_COUNT; index += 1) {
    const coin = document.createElement('span')
    coin.className = 'credit-fly-coin credit-coin' // the credit gold (the icon's own class is on its wrapper, not the svg)
    const art = source?.cloneNode(true)
    if (art) coin.append(art)
    layer.append(coin)
    const frames = coinFrames(from, to, index)
    // The coin is hidden (CSS) before its turn and after its last frame; `step-end` on every keyframe: each position holds for its whole frame, then the next appears.
    animations.push(coin.animate(
      frames.map((frame, step) => ({
        offset: step / COIN_FLIGHT_FRAMES, // frame `step` shows for its 100 ms, then the next
        transform: `translate(${frame.x}px, ${frame.y}px) translate(-50%, -50%) scale(${frame.scale})`,
        opacity: 1,
        easing: 'step-end',
      })),
      { duration: COIN_FLIGHT_FRAMES * COIN_FRAME_MS, delay: index * COIN_FRAME_MS, fill: 'none' },
    ))
  }
  document.body.append(layer)
  window.setTimeout(() => { animations.forEach((animation) => animation.cancel()); layer.remove() }, FLIGHT_END_MS + COIN_FRAME_MS)
  return new Promise((resolve) => window.setTimeout(resolve, FIRST_ARRIVAL_MS))
}
