/**
 * Wide-window scale (docs/DESIGN_SYSTEM.md 「넓은 화면 확대」): <html> gets CSS `zoom: var(--app-zoom)` on wide windows,
 * and a zoomed `100vh` is drawn zoom × the window (it overflows and scrolls). So every viewport length in the app's CSS
 * (including Tailwind's `h-screen`, `max-h-[90dvh]` …) is divided by the zoom at build time, in one place:
 *   `100dvh` → `calc(100dvh / var(--app-zoom, 1))`
 * Inline styles written in TS/TSX are not CSS files: they use the same form by hand (src/shared/lib/app-zoom.ts).
 *
 * Container query lengths (cqw, cqh, cqi, cqb, cqmin, cqmax) get the same kind of step against `--cq-zoom`, which is 1
 * except on an engine that multiplies them by the zoom once more (WebKit 26: a `100cqw` child of a 100px container is
 * 133px under zoom 4/3, where Chromium gives 100px). The guard measures that once (installAppZoomGuard) and sets
 * `data-cq-zoom-fix` on <html>, which makes `--cq-zoom` the app zoom (index.css):
 *   `34cqw` → `calc(34cqw / var(--cq-zoom, 1))`
 */
/** The part of a PostCSS plugin used here (postcss is Vite's own dependency, not the app's). */
type PostcssPlugin = { postcssPlugin: string; Declaration(decl: { prop: string; value: string }): void }

/**
 * url(…) and strings are kept as they are; otherwise a number with a viewport unit (vh, dvh, svh, lvh, vw, vmin …) not
 * already divided (PostCSS visits a changed declaration again, so the step must be idempotent).
 */
const TOKEN = /url\([^)]*\)|"[^"]*"|'[^']*'|(?<![\w.#-])(-?(?:\d+\.?\d*|\.\d+)[sdl]?v(?:h|w|min|max|i|b))(?![\w-])(?! \/ var\(--app-zoom)/g

/** Divides every viewport length in one declaration value by the app zoom. Values without one come back unchanged. */
export function zoomViewportUnits(value: string): string {
  if (!/v(?:h|w|min|max|i|b)\b/.test(value)) return value
  return value.replace(TOKEN, (match, length: string | undefined) => (length ? `calc(${length} / var(--app-zoom, 1))` : match))
}

const CONTAINER_TOKEN = /url\([^)]*\)|"[^"]*"|'[^']*'|(?<![\w.#-])(-?(?:\d+\.?\d*|\.\d+)cq(?:w|h|i|b|min|max))(?![\w-])(?! \/ var\(--cq-zoom)/g

/** Divides every container query length in one declaration value by `--cq-zoom`. Values without one come back unchanged. */
export function zoomContainerUnits(value: string): string {
  if (!/cq(?:w|h|i|b|min|max)\b/.test(value)) return value
  return value.replace(CONTAINER_TOKEN, (match, length: string | undefined) => (length ? `calc(${length} / var(--cq-zoom, 1))` : match))
}

/** PostCSS step for vite.config.ts `css.postcss` (runs on every CSS file, after Tailwind generates its utilities). */
export function viewportZoomPostcss(): PostcssPlugin {
  return {
    postcssPlugin: 'capsule-viewport-zoom',
    Declaration(decl) {
      // `zoom` itself and the zoom variable never take viewport units; skip them so the rule cannot feed itself.
      if (decl.prop === 'zoom' || decl.prop === '--app-zoom' || decl.prop === '--cq-zoom') return
      const next = zoomContainerUnits(zoomViewportUnits(decl.value))
      if (next !== decl.value) decl.value = next
    },
  }
}
