import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { zoomContainerUnits, zoomViewportUnits, viewportZoomPostcss } from '../server/viewport-zoom.ts'
import { APP_ZOOM_MEDIA, CQ_ZOOM_FIX, containerUnitsZoomed, installAppZoomGuard, appZoom, cssViewport, renderPixelRatio, toCss } from '../src/shared/lib/app-zoom.ts'

test('viewport lengths in CSS are divided by the app zoom', () => {
  assert.equal(zoomViewportUnits('100vh'), 'calc(100vh / var(--app-zoom, 1))')
  assert.equal(zoomViewportUnits('min(760px, 90dvh)'), 'min(760px, calc(90dvh / var(--app-zoom, 1)))')
  assert.equal(zoomViewportUnits('calc(100vw - 32px)'), 'calc(calc(100vw / var(--app-zoom, 1)) - 32px)')
  assert.equal(zoomViewportUnits('-50vw .5svh 1.5lvh 12vmin'), 'calc(-50vw / var(--app-zoom, 1)) calc(.5svh / var(--app-zoom, 1)) calc(1.5lvh / var(--app-zoom, 1)) calc(12vmin / var(--app-zoom, 1))')
})

test('values without viewport lengths, urls, strings and names are left alone', () => {
  for (const value of ['12px', 'url(a100vh.png)', '"100vh"', 'var(--x-100vh)', 'clamp(1rem, 2em, 3rem)', '#100vh']) assert.equal(zoomViewportUnits(value), value)
  assert.equal(zoomViewportUnits('url(a100vh.png) 10vw'), 'url(a100vh.png) calc(10vw / var(--app-zoom, 1))')
})

test('the PostCSS step is idempotent (PostCSS visits a changed declaration again)', () => {
  const once = zoomViewportUnits('max(100dvh, 40vw)')
  assert.equal(zoomViewportUnits(once), once)
  const plugin = viewportZoomPostcss()
  const decl = { prop: 'height', value: '100vh' }
  plugin.Declaration(decl)
  plugin.Declaration(decl)
  assert.equal(decl.value, 'calc(100vh / var(--app-zoom, 1))')
  const zoom = { prop: 'zoom', value: 'var(--app-zoom)' }
  plugin.Declaration(zoom)
  assert.equal(zoom.value, 'var(--app-zoom)')
})

test('the zoom steps grow with the window and need the height too', () => {
  const css = readFileSync(new URL('../src/styles/index.css', import.meta.url), 'utf8')
  const steps = [...css.matchAll(/@media \(min-width: (\d+)px\) and \(min-height: (\d+)px\) \{ :root \{ --app-zoom: ([\d.]+); \} \}/g)]
    .map(([, width, height, zoom]) => ({ width: Number(width), height: Number(height), zoom: Number(zoom) }))
  assert.ok(steps.length >= 3)
  assert.ok(steps[0]!.width > 1920, '1440–1920px windows keep zoom 1')
  for (let i = 1; i < steps.length; i++) {
    const [a, b] = [steps[i - 1]!, steps[i]!]
    assert.ok(b.width > a.width && b.height > a.height && b.zoom > a.zoom, 'monotonic, so the largest matching step wins')
  }
  for (const step of steps) {
    // Each step lays the page out at least ~1760 × ~860 CSS px.
    assert.ok(step.width / step.zoom >= 1760, `${step.width}px / ${step.zoom}`)
    assert.ok(step.height / step.zoom >= 860, `${step.height}px / ${step.zoom}`)
  }
  assert.match(css, /html \{ zoom: var\(--app-zoom\); \}/)
  // The PIP window keeps its own small layout: never enlarged.
  assert.match(css, /:root\[data-connection-pip\] \{ --app-zoom: 1; \}/)
})

test('screen ↔ CSS helpers', () => {
  const doc = { documentElement: { currentCSSZoom: 1.25 } } as unknown as Document
  assert.equal(appZoom(doc), 1.25)
  assert.equal(appZoom({ documentElement: { currentCSSZoom: 0 } } as unknown as Document), 1)
  assert.equal(appZoom(undefined), 1)
  assert.equal(toCss(250, 1.25), 200)
  const win = { devicePixelRatio: 3, document: doc } as unknown as Window
  // The cap applies to the device ratio; the zoom multiplies on top.
  assert.equal(renderPixelRatio(2, win), 2.5)
  assert.equal(renderPixelRatio(undefined, win), 3.75)
  assert.deepEqual(cssViewport(2), { width: 0, height: 0 })
})

/**
 * A document whose `--app-zoom` is `zoom` and whose root has the computed `zoom` `applied()` (the same value unless a
 * test lags it: a transition) — `applied` undefined: an engine without a computed zoom. The probe's rect is
 * `rectWidth`, or `rect(applied)` when given (a standard engine: 100 × the zoom the root has now).
 */
function zoomDocument(initialZoom: number, rectWidth: number, options: { applied?: (zoom: number, frame: number) => number | undefined; rect?: (applied: number | undefined) => number; childRatio?: number } = {}) {
  let zoom = initialZoom
  let legacy = false
  let cqFix = false
  let frame = 0
  const frames: (() => void)[] = []
  const applied = () => (legacy ? 1 : options.applied ? options.applied(zoom, frame) : zoom)
  let reads = 0
  let removed = 0
  let attached = 0
  const listeners = new Set<() => void>()
  const root = {
    appendChild: () => { attached++ },
    setAttribute: (name: string) => {
      if (name === CQ_ZOOM_FIX) { cqFix = true; return }
      assert.equal(name, 'data-zoom-legacy')
      legacy = true
    },
    get currentCSSZoom() { return legacy ? 1 : zoom },
  }
  const doc = {
    documentElement: root,
    defaultView: {
      getComputedStyle: () => {
        const value = applied()
        return { getPropertyValue: () => String(legacy ? 1 : zoom), ...(value === undefined ? {} : { zoom: String(value) }) }
      },
      requestAnimationFrame: (cb: () => void) => { frames.push(cb); return frames.length },
      matchMedia: (query: string) => {
        assert.equal(query, APP_ZOOM_MEDIA)
        return {
          addEventListener: (_: string, cb: () => void) => listeners.add(cb),
          removeEventListener: (_: string, cb: () => void) => listeners.delete(cb),
        }
      },
    },
    // The probe (a size container) and its `100cqw` child: the child is `childRatio` × the probe (1: a standard engine).
    createElement: () => {
      const width = () => (options.rect ? options.rect(applied()) : rectWidth)
      const element = {
        style: { cssText: '' },
        appendChild: (node: { style: { cssText: string } }) => { assert.match(node.style.cssText, /width: 100cqw/) },
        getBoundingClientRect: () => {
          if (element.style.cssText.includes('100cqw')) return { width: width() * (options.childRatio ?? 1) }
          reads++
          assert.match(element.style.cssText, /container-type: inline-size/)
          return { width: width() }
        },
        remove: () => { removed++ },
      }
      return element
    },
  } as unknown as Document
  return {
    doc,
    cqFix: () => cqFix,
    state: () => ({ legacy, reads, removed, attached, listeners: listeners.size }),
    change: (next: number) => { zoom = next; for (const cb of listeners) cb() },
    /** Runs the frames asked for so far (one frame passes). */
    tick: () => { frame++; for (const cb of frames.splice(0)) cb() },
    pending: () => frames.length,
  }
}

test('standard zoom rects keep enlargement and are measured only once', () => {
  const fixture = zoomDocument(1.3333, 133.328125)
  installAppZoomGuard(fixture.doc)
  assert.equal(appZoom(fixture.doc), 1.3333)
  assert.deepEqual(fixture.state(), { legacy: false, reads: 1, removed: 1, attached: 1, listeners: 0 })
  fixture.change(2)
  assert.equal(fixture.state().reads, 1)
})

test('legacy unscaled rects disable enlargement via the shared CSS variable', () => {
  const fixture = zoomDocument(1.3333, 100)
  installAppZoomGuard(fixture.doc)
  assert.equal(appZoom(fixture.doc), 1)
  assert.deepEqual(fixture.state(), { legacy: true, reads: 1, removed: 1, attached: 1, listeners: 0 })
  const css = readFileSync(new URL('../src/styles/index.css', import.meta.url), 'utf8')
  assert.match(css, /:root\[data-zoom-legacy\] \{ --app-zoom: 1; \}/)
})

test('zoom 1 does not measure or change the document; first enlargement checks compatibility', () => {
  for (const width of [100, 125]) {
    const fixture = zoomDocument(1, width)
    installAppZoomGuard(fixture.doc)
    assert.equal(appZoom(fixture.doc), 1)
    assert.deepEqual(fixture.state(), { legacy: false, reads: 0, removed: 0, attached: 0, listeners: 1 })
    fixture.change(1.25)
    assert.equal(fixture.state().legacy, width === 100)
    assert.equal(fixture.state().reads, 1)
    assert.equal(fixture.state().removed, 1)
  }
  const css = readFileSync(new URL('../src/styles/index.css', import.meta.url), 'utf8')
  assert.ok(css.includes(`@media ${APP_ZOOM_MEDIA}`), 'the deferred check follows the first CSS enlargement boundary')
})

test('a zoom still on its way (reduced motion used to animate it) is waited for, not taken for a legacy engine', () => {
  // The root reaches the zoom two frames late; a standard engine's rect follows the zoom the root has.
  const fixture = zoomDocument(1.3333, 0, {
    applied: (zoom, frame) => (frame < 2 ? 1 : zoom),
    rect: (applied) => 100 * (applied ?? 1),
  })
  installAppZoomGuard(fixture.doc)
  assert.equal(fixture.state().reads, 0, 'not measured while the root is still at 1')
  fixture.tick()
  assert.equal(fixture.state().reads, 0)
  fixture.tick()
  assert.deepEqual(fixture.state(), { legacy: false, reads: 1, removed: 1, attached: 1, listeners: 0 })
  assert.equal(fixture.pending(), 0)
})

test('a zoom that never settles is measured against what the root has after a bounded wait', () => {
  const fixture = zoomDocument(1.3333, 0, { applied: () => 1, rect: (applied) => 100 * (applied ?? 1) })
  installAppZoomGuard(fixture.doc)
  for (let i = 0; i < 40 && fixture.pending(); i++) fixture.tick()
  assert.equal(fixture.pending(), 0, 'the wait ends')
  assert.equal(fixture.state().legacy, false)
  assert.equal(fixture.state().reads, 1)
})

test('legacy WebKit (zoom applied, rects unscaled) is still found; no computed zoom: measured against --app-zoom', () => {
  const legacy = zoomDocument(1.3333, 100)
  installAppZoomGuard(legacy.doc)
  assert.equal(legacy.state().legacy, true)
  const noComputed = zoomDocument(1.3333, 100, { applied: () => undefined })
  installAppZoomGuard(noComputed.doc)
  assert.equal(noComputed.state().legacy, true)
  const scaled = zoomDocument(1.3333, 133.33, { applied: () => undefined })
  installAppZoomGuard(scaled.doc)
  assert.equal(scaled.state().legacy, false)
})

test('<html> never transitions its zoom (the reduced-motion rule gives every property a short transition)', () => {
  const css = readFileSync(new URL('../src/styles/index.css', import.meta.url), 'utf8')
  assert.match(css, /html \{ transition-property: none; \}/)
  assert.match(css, /transition-duration: 0\.01ms !important/)
})

test('container query lengths zoomed twice (WebKit 26) turn on the cq compensation; standard engines and zoom 1 do not', () => {
  const webkit = zoomDocument(1.3333, 133.328125, { childRatio: 1.3333 })
  installAppZoomGuard(webkit.doc)
  assert.equal(webkit.cqFix(), true)
  assert.equal(webkit.state().legacy, false)
  const chrome = zoomDocument(1.3333, 133.328125, { childRatio: 133.296875 / 133.328125 })
  installAppZoomGuard(chrome.doc)
  assert.equal(chrome.cqFix(), false)
  // 1440–1920 windows (zoom 1): nothing measured, nothing changed; the first enlargement measures.
  const small = zoomDocument(1, 0, { childRatio: 1.25, rect: (applied) => 100 * (applied ?? 1) })
  installAppZoomGuard(small.doc)
  assert.equal(small.cqFix(), false)
  assert.equal(small.state().reads, 0)
  small.change(1.25)
  assert.equal(small.cqFix(), true)
  // A legacy engine already turns the zoom off (--app-zoom 1): no second flag.
  const legacy = zoomDocument(1.3333, 100, { childRatio: 1.3333 })
  installAppZoomGuard(legacy.doc)
  assert.equal(legacy.state().legacy, true)
  assert.equal(legacy.cqFix(), false)
})

test('the cq decision sits half way between 1× and the zoom', () => {
  assert.equal(containerUnitsZoomed(133.33, 177.77, 1.3333), true)
  assert.equal(containerUnitsZoomed(133.33, 133.3, 1.3333), false)
  assert.equal(containerUnitsZoomed(112.5, 126.5, 1.125), true)
  assert.equal(containerUnitsZoomed(112.5, 113, 1.125), false)
  assert.equal(containerUnitsZoomed(100, 133, 1), false, 'no zoom: nothing to tell apart')
  assert.equal(containerUnitsZoomed(0, 133, 1.3333), false)
  assert.equal(containerUnitsZoomed(100, Number.NaN, 1.3333), false)
})

test('container query lengths in CSS are divided by --cq-zoom, which only the cq flag sets', () => {
  assert.equal(zoomContainerUnits('34cqw'), 'calc(34cqw / var(--cq-zoom, 1))')
  assert.equal(zoomContainerUnits('max(10px, 1.3cqw)'), 'max(10px, calc(1.3cqw / var(--cq-zoom, 1)))')
  assert.equal(zoomContainerUnits('calc(50% - 74.6cqh) .5cqi -2cqb 3cqmin 4cqmax'), 'calc(50% - calc(74.6cqh / var(--cq-zoom, 1))) calc(.5cqi / var(--cq-zoom, 1)) calc(-2cqb / var(--cq-zoom, 1)) calc(3cqmin / var(--cq-zoom, 1)) calc(4cqmax / var(--cq-zoom, 1))')
  for (const value of ['12px', 'url(a10cqw.png)', '"10cqw"', 'var(--x-10cqw)', '#10cqw', '10vw']) assert.doesNotMatch(zoomContainerUnits(value), /--cq-zoom/)
  const once = zoomContainerUnits('clamp(320px, 33cqw, 388px)')
  assert.equal(zoomContainerUnits(once), once)
  const plugin = viewportZoomPostcss()
  const decl = { prop: 'width', value: 'calc(100cqw - 10vw)' }
  plugin.Declaration(decl)
  plugin.Declaration(decl)
  assert.equal(decl.value, 'calc(calc(100cqw / var(--cq-zoom, 1)) - calc(10vw / var(--app-zoom, 1)))')
  const css = readFileSync(new URL('../src/styles/index.css', import.meta.url), 'utf8')
  assert.match(css, /:root\[data-cq-zoom-fix\] \{ --cq-zoom: var\(--app-zoom\); \}/)
  assert.ok(!/(^|[;{\s])--cq-zoom:/m.test(css.replace(/:root\[data-cq-zoom-fix\] \{ --cq-zoom: var\(--app-zoom\); \}/, '')), 'set nowhere else: 1 by default')
})
