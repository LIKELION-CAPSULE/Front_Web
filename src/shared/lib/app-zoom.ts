/**
 * Wide-window scale (docs/DESIGN_SYSTEM.md 「넓은 화면 확대」). On a wide window the whole app is enlarged in steps with
 * CSS `zoom` on <html> (index.css, `--app-zoom`), so a 2560-wide window lays out like a 1920-wide one.
 *
 * Under standard zoom there are two coordinate spaces (legacy engines keep zoom 1 via installAppZoomGuard):
 * - screen space: `getBoundingClientRect()`, pointer `clientX/Y`, `innerWidth/innerHeight`, `elementFromPoint`,
 *   window scroll (`scrollY`, `scrollTo`) and media queries. These agree with each other, so mixing them is fine.
 * - CSS space: the px written to `style` (left, top, width, transform …), `offsetWidth`/`clientWidth`, an element's own
 *   `scrollTop`/`scrollLeft`, and `vh`/`vw` (compensated at build time, see server/viewport-zoom.ts).
 * A screen value written to `style` must be divided by the zoom (`toCss`), and a canvas backing store multiplied by it
 * (`renderPixelRatio`), or it is drawn at the lower resolution and stretched.
 */

/** Current zoom of the document (1 when not enlarged). */
export function appZoom(doc: Document | undefined = typeof document === 'undefined' ? undefined : document): number {
  const root = doc?.documentElement
  if (!root) return 1
  const current = (root as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom
  const zoom = typeof current === 'number' ? current : Number.parseFloat(doc.defaultView?.getComputedStyle(root).zoom ?? '1')
  return Number.isFinite(zoom) && zoom > 0 ? zoom : 1
}

/** Screen px (rect, clientX, innerWidth) → CSS px for `style`. */
export function toCss(screenPx: number, zoom = appZoom()): number {
  return screenPx / zoom
}

/** The window in CSS px: what fits on screen under the zoom (for `position: fixed` placement). */
export function cssViewport(zoom = appZoom()): { width: number; height: number } {
  if (typeof window === 'undefined') return { width: 0, height: 0 }
  return { width: window.innerWidth / zoom, height: window.innerHeight / zoom }
}

/**
 * Device pixels per CSS px of a canvas: min(devicePixelRatio, `maxDpr`) × zoom. The cap keeps its meaning on screen (a
 * canvas covering the same screen area gets the same pixel count, enlarged or not).
 */
export function renderPixelRatio(maxDpr = Number.POSITIVE_INFINITY, win: Window | undefined = typeof window === 'undefined' ? undefined : window): number {
  return Math.min(win?.devicePixelRatio || 1, maxDpr) * appZoom(win?.document)
}

/** The whole window as inline-style lengths (inline styles skip the build-time `vh`/`vw` step, see index.css). */
export const VIEWPORT_WIDTH = 'calc(100vw / var(--app-zoom, 1))'
export const VIEWPORT_HEIGHT = 'calc(100dvh / var(--app-zoom, 1))'
export const VIEWPORT_SMALL_HEIGHT = 'calc(100svh / var(--app-zoom, 1))'

/** First enlargement boundary in index.css; smaller windows need no compatibility measurement. */
export const APP_ZOOM_MEDIA = '(min-width: 2048px) and (min-height: 968px)'

/**
 * Set on <html> when container query lengths are zoomed twice (index.css then divides them by the zoom once). WebKit 26
 * resolves `cqw` in screen px and zooms the result again (measured 2026-11-30 in the Safari audit, F1); Chromium does not.
 */
export const CQ_ZOOM_FIX = 'data-cq-zoom-fix'

/**
 * Whether a `100cqw` child (`childWidth`, screen px) of a container `containerWidth` wide is the zoom times too wide.
 * Half way between 1× and `zoom`× decides, so rounding never flips it; no zoom, nothing to tell apart.
 */
export function containerUnitsZoomed(containerWidth: number, childWidth: number, zoom: number): boolean {
  if (!(zoom > 1) || !(containerWidth > 0) || !Number.isFinite(childWidth)) return false
  return childWidth / containerWidth > (1 + zoom) / 2
}

/** Frames the guard waits for the root's zoom to reach `--app-zoom` (a transition, late CSS) before it decides. */
const SETTLE_FRAMES = 30

/**
 * Run before mounting the app, after global CSS has loaded. One hidden rect read verifies the engine itself,
 * rather than currentCSSZoom availability (older WebKit reports unscaled rects under CSS zoom); a second read in the
 * same probe tells whether container query lengths are zoomed twice (CQ_ZOOM_FIX).
 * A boot at zoom 1 defers that read until the first enlargement; the result remains valid across later steps.
 *
 * The rect is compared with the zoom the root actually has (computed `zoom`), not only with `--app-zoom`: when the two
 * differ the zoom is still on its way (2026-11-29: with reduced motion the global `transition-duration: 0.01ms` rule
 * animated `zoom` on <html>, so a standard engine read 100px against 133px and was taken for a legacy one), so the
 * guard looks again on the next frames instead of deciding. An engine without a computed `zoom` is measured against
 * `--app-zoom` as before (no enlargement there either way).
 */
export function installAppZoomGuard(doc: Document = document): void {
  const win = doc.defaultView
  if (!win) return
  const root = doc.documentElement
  const media = win.matchMedia(APP_ZOOM_MEDIA)
  let waited = 0
  const check = () => {
    const style = win.getComputedStyle(root)
    const zoom = Number.parseFloat(style.getPropertyValue('--app-zoom'))
    if (!Number.isFinite(zoom) || zoom <= 1) return
    const applied = Number.parseFloat((style as CSSStyleDeclaration & { zoom?: string }).zoom ?? '')
    if (Number.isFinite(applied) && Math.abs(applied - zoom) > 0.001 && waited < SETTLE_FRAMES && typeof win.requestAnimationFrame === 'function') {
      waited++
      win.requestAnimationFrame(check)
      return
    }
    const expected = Number.isFinite(applied) && applied > 0 ? applied : zoom
    // The probe is also a size container: its `100cqw` child is as wide as it on a standard engine, and the zoom times
    // as wide on one that multiplies container query lengths by the zoom once more (WebKit 26, CQ_ZOOM_FIX).
    const probe = doc.createElement('div')
    probe.style.cssText = 'all: initial; position: fixed; left: -10000px; top: 0; width: 100px; height: 0; visibility: hidden; pointer-events: none; container-type: inline-size;'
    const child = doc.createElement('div')
    child.style.cssText = 'all: initial; display: block; width: 100cqw; height: 0;'
    probe.appendChild(child)
    root.appendChild(probe)
    try {
      const width = probe.getBoundingClientRect().width
      if (Math.abs(width - 100 * expected) > 0.5) root.setAttribute('data-zoom-legacy', '')
      else if (containerUnitsZoomed(width, child.getBoundingClientRect().width, expected)) root.setAttribute(CQ_ZOOM_FIX, '')
    } finally {
      probe.remove()
      media.removeEventListener('change', check)
    }
  }
  media.addEventListener('change', check)
  check()
}
