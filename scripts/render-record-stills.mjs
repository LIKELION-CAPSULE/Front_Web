// Renders the connection record's stills (src/assets/characters/<mate>/record/, committed): each mate's production v2
// model in the hero still's exact view (760×900 CSS px at 2x, `CHAERIN_V2_RENDERS.hero`), wearing the face the record
// page gives the model (MatePreview `mode="record"`: `smile` → DEFAULT_EXPRESSION_MAPPING.greet, `celebrate` (stage-up)
// → record-stills.ts `RECORD_CELEBRATE_EXPRESSION`, as v2 names), once that face has fully settled (expression 300 ms, its pose 500 ms, then the hair).
// The record page shows this still while the model loads and swaps to the model with the same face, size and place.
//
// The models are the production ones (GET /api/login-mates, values below), loaded from their public URLs for rendering
// only: no model or engine file is saved. The renderer is the app's own `AlivingRenderer` (same engine boot, transparent
// background, camera and pixel ratio as the record page), loaded from the dev server's modules into an empty page.
//
// Needs a dev server (any data source; nothing of the app runs) and Playwright (not a project dependency):
//
//   npx vite --host 127.0.0.1 --port 5241 --strictPort &
//   PLAYWRIGHT_MODULE=/path/to/node_modules/playwright/index.mjs \
//   PLAYWRIGHT_CHROMIUM=<installed Chromium or Chrome, optional> \
//     node scripts/render-record-stills.mjs http://127.0.0.1:5241
//
// Re-render after a production model or the engine changes (update PRODUCTION_MATES), or after the record faces change.
/* global document, Image, requestAnimationFrame -- page.evaluate bodies run in the browser */
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const BUCKET = 'https://belbmclzeenlntgpekww.supabase.co/storage/v1/object/public/live2d-model/'
const ENGINE = `${BUCKET}aliving2d/v2/`
/** Production GET /api/login-mates (2026-12-01): app mate id, model path in the bucket, still folder. */
const PRODUCTION_MATES = [
  { mateId: 'chaerin', model: 'chaerin/v6/model.json', dir: 'chaerin-v2' },
  { mateId: 'dohyun', model: 'dohyun/v1/model.json', dir: 'seojin' },
]
/** The hero still's 1x size (CHAERIN_V2_RENDERS.hero); captured at 2x like the hero still. */
const STAGE = [760, 900]
const QUALITY = 0.86
/** Settling time after the face is set: expression 300 ms + pose 500 ms (player.js), then the hair's physics. */
const SETTLE_MS = 1600
const SAMPLES = 5

const [origin = 'http://127.0.0.1:5241', out] = process.argv.slice(2)
const assetsRoot = out ? `${out.replace(/\/$/, '')}/` : fileURLToPath(new URL('../src/assets/characters/', import.meta.url))

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined, args: ['--headless=new'] })
const page = await (await browser.newContext({ viewport: { width: 1000, height: 1000 }, deviceScaleFactor: 2 })).newPage()
page.on('console', message => { if (message.type() === 'error' || message.type() === 'warning') console.warn(`[page] ${message.text()}`) })
// A blank page on the dev server's origin (the app itself is not started); the renderer's modules come from the server.
await page.route(`${origin}/__record-still`, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>' }))
await page.goto(`${origin}/__record-still`, { waitUntil: 'load' })
await page.evaluate(([width, height]) => {
  document.documentElement.style.background = 'transparent'
  document.body.style.cssText = 'margin:0;background:transparent'
  const stage = document.createElement('div')
  stage.id = 'record-stage'
  stage.style.cssText = `position:relative;width:${width}px;height:${height}px`
  document.body.append(stage)
}, STAGE)

// The record page's two faces, from the same constants MatePreview uses.
const faces = await page.evaluate(async () => {
  const { DEFAULT_EXPRESSION_MAPPING } = await import('/src/features/auth/login-backgrounds/desktop/desktop-config.ts')
  const { toV2ExpressionName } = await import('/src/features/mate-render/expression-map.ts')
  // record-stills.ts imports the stills themselves, so its constant is read from the source text.
  const source = await (await fetch('/src/features/mates/record-stills.ts?raw')).text()
  const celebrate = /RECORD_CELEBRATE_EXPRESSION = '([^']+)'/.exec(source)?.[1]
  return {
    smile: toV2ExpressionName(DEFAULT_EXPRESSION_MAPPING.greet),
    celebrate: toV2ExpressionName(celebrate),
  }
})
console.log(`record faces: smile → ${faces.smile}, celebrate → ${faces.celebrate}`)

for (const mate of PRODUCTION_MATES) {
  const outDir = `${assetsRoot}${mate.dir}/record/`
  mkdirSync(outDir, { recursive: true })
  const expressions = [...new Set([faces.smile, faces.celebrate])]
  for (const expression of expressions) {
    await page.evaluate(async ({ modelUrl, engine, expression }) => {
      const { AlivingRenderer } = await import('/src/features/mate-render/AlivingRenderer.ts')
      const { computePreviewView } = await import('/src/features/mate-render/aliving-view.ts')
      globalThis.__recordRenderer?.destroy()
      const box = document.getElementById('record-stage')
      box.replaceChildren()
      // `.mate-aliving-host` (mates.css)
      const host = document.createElement('div')
      host.style.cssText = 'position:absolute;inset:0;overflow:hidden'
      box.append(host)
      const renderer = new AlivingRenderer({
        modelUrl,
        engineUrl: `${engine}engine.js`,
        playerUrl: `${engine}player.js`,
        reactionsUrl: `${engine}reactions.json`,
        initialView: computePreviewView(host.clientWidth, host.clientHeight),
      })
      globalThis.__recordRenderer = renderer
      renderer.attach(host)
      await new Promise((resolve, reject) => {
        const check = () => renderer.getStatus() === 'ready' ? resolve() : renderer.getStatus() === 'error' ? reject(new Error(`Could not load ${modelUrl}`)) : undefined
        renderer.subscribe(check)
        check()
      })
      renderer.lookAt(0, 0)
      renderer.setExpression(expression)
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    }, { modelUrl: `${BUCKET}${mate.model}`, engine: ENGINE, expression })
    await page.waitForTimeout(SETTLE_MS)
    const box = await page.locator('#record-stage').boundingBox()
    const shots = []
    for (let index = 0; index < SAMPLES; index++) {
      // Eyes ahead (the player glances around by itself 3 s after the last look).
      await page.evaluate(() => globalThis.__recordRenderer.lookAt(0, 0))
      await page.waitForTimeout(240)
      shots.push((await page.screenshot({ clip: box, omitBackground: true })).toString('base64'))
    }
    // Keep the most typical sample, so a blink never ends up in the still.
    const { best, webp } = await page.evaluate(async ({ shots, width, height, quality }) => {
      const images = await Promise.all(shots.map(async (base64) => {
        const image = new Image()
        image.src = `data:image/png;base64,${base64}`
        await image.decode()
        if (image.width !== width * 2 || image.height !== height * 2) throw new Error(`Capture is ${image.width}×${image.height}, expected ${width * 2}×${height * 2}.`)
        return image
      }))
      const small = images.map((image) => {
        const canvas = document.createElement('canvas')
        canvas.width = 190
        canvas.height = 225
        const context = canvas.getContext('2d')
        context.drawImage(image, 0, 0, canvas.width, canvas.height)
        return context.getImageData(0, 0, canvas.width, canvas.height).data
      })
      const distance = (a, b) => {
        let sum = 0
        for (let index = 0; index < a.length; index += 4) sum += Math.abs(a[index] - b[index]) + Math.abs(a[index + 3] - b[index + 3])
        return sum
      }
      let best = 0
      let bestScore = Infinity
      small.forEach((pixels, index) => {
        const score = small.reduce((total, other, otherIndex) => total + (otherIndex === index ? 0 : distance(pixels, other)), 0)
        if (score < bestScore) { bestScore = score; best = index }
      })
      const canvas = document.createElement('canvas')
      canvas.width = width * 2
      canvas.height = height * 2
      canvas.getContext('2d').drawImage(images[best], 0, 0)
      return { best, webp: canvas.toDataURL('image/webp', quality).split(',')[1] }
    }, { shots, width: STAGE[0], height: STAGE[1], quality: QUALITY })
    writeFileSync(`${outDir}${expression}.webp`, Buffer.from(webp, 'base64'))
    console.log(`wrote ${outDir}${expression}.webp (sample ${best + 1}/${SAMPLES})`)
  }
  const manifest = {
    mateId: mate.mateId,
    model: `${BUCKET}${mate.model}`,
    engine: ENGINE,
    size: [STAGE[0] * 2, STAGE[1] * 2],
    view: 'CHAERIN_V2_RENDERS.hero (zoom 1.9718, cx 640, cy 384.6)',
    faces,
    renderedAt: new Date().toISOString().slice(0, 10),
  }
  writeFileSync(`${outDir}record.json`, `${JSON.stringify(manifest, null, 2)}\n`)
  console.log(`wrote ${outDir}record.json`)
}
await page.evaluate(() => globalThis.__recordRenderer?.destroy())
await browser.close()
