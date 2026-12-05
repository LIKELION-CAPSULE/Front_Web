// Renders the avatar picker's posters (src/assets/avatars/posters/, committed): for each production avatar, its Live2D
// model's held start frame (live2d-stage.ts `holdStart`: the exact first frame the picker draws, which it holds while
// it fades in over the poster) on the whole 4:5 stage at 640×800 CSS px, transparent, as <key>.webp (1x) and
// <key>@2x.webp (2x), plus posters.json (the avatar id, model path and framing each poster was drawn with;
// avatar-poster-match.ts only uses a poster for that same model and framing).
//
// The models are the production ones (GET /api/avatars, values below), loaded from their public URLs for rendering only:
// no model file is saved. The stage is the app's own `Live2DStage` (same renderer, placement, resolution cap and start
// frame), loaded from the dev server's modules into an empty page; only the stage's light and waist fade are left
// out — the picker draws the poster inside the same stage, so it gets the same light and fade as the model.
//
// Needs a dev server (any data source; nothing of the app runs) and Playwright (not a project dependency):
//
//   npx vite --port 5231 --strictPort &
//   PLAYWRIGHT_MODULE=/path/to/node_modules/playwright/index.mjs \
//   PLAYWRIGHT_CHROMIUM=<installed Chromium or Chrome, optional> \
//     node scripts/capture-avatar-posters.mjs http://127.0.0.1:5231 [out-dir]
//
// Re-render after the server's avatar list, a model or its framing changes (and update PRODUCTION_AVATARS), or after the
// start frame rule changes (`START_POSE_FRAMES` / `START_POSE_FRAME_MS`).
/* global document, Image, location, requestAnimationFrame -- page.evaluate bodies run in the browser */
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const BUCKET = 'https://belbmclzeenlntgpekww.supabase.co/storage/v1/object/public/live2d-model/'
/**
 * Production GET /api/avatars (2026-12-05): id, model path in the bucket and framing. Only Live2D 「original
 * characters」 may be drawn here (id 3, a collaboration character, was taken off the list on 2026-12-01).
 */
const PRODUCTION_AVATARS = [
  { key: 'haru', avatarId: 1, model: 'haru/v1/Haru.model3.json', scale: 1, offsetX: 0, offsetY: 0 },
  { key: 'hiyori', avatarId: 2, model: 'hiyori/v1/hiyori_pro_t11.model3.json', scale: 1, offsetX: 0, offsetY: 0 },
  { key: 'chitose', avatarId: 4, model: 'chitose/v1/chitose.model3.json', scale: 1, offsetX: 0, offsetY: 0 },
]
/** Poster stage size in CSS px (4:5, about the largest onboarding stage); captured at 2x. */
const STAGE = [640, 800]
const QUALITY = 0.92

const [origin = 'http://127.0.0.1:5231', out] = process.argv.slice(2)
const outDir = out ? `${out.replace(/\/$/, '')}/` : fileURLToPath(new URL('../src/assets/avatars/posters/', import.meta.url))
mkdirSync(outDir, { recursive: true })

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined, args: ['--headless=new'] })
// Device pixel ratio 2 (the stage's resolution cap), below the app's wide-window zoom steps (index.css).
const page = await (await browser.newContext({ viewport: { width: 1200, height: 1000 }, deviceScaleFactor: 2 })).newPage()
page.on('console', message => { if (message.type() === 'error' || message.type() === 'warning') console.warn(`[page] ${message.text()}`) })
// A blank page on the dev server's origin (the app itself is not started: its local mock blocks outside requests);
// the stage's modules come from the dev server.
await page.route(`${origin}/__avatar-poster`, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>' }))
await page.goto(`${origin}/__avatar-poster`, { waitUntil: 'load' })
// An empty, transparent page with one stage-sized box (the picker's `.avatar-picker-model` → `.live2d-host`).
await page.evaluate(([width, height]) => {
  document.body.innerHTML = ''
  document.documentElement.style.background = 'transparent'
  document.body.style.cssText = 'margin:0;background:transparent'
  const stage = document.createElement('div')
  stage.id = 'poster-stage'
  stage.style.cssText = `position:relative;width:${width}px;height:${height}px`
  document.body.append(stage)
}, STAGE)

const manifest = { size: [STAGE[0] * 2, STAGE[1] * 2], avatars: [] }
for (const avatar of PRODUCTION_AVATARS) {
  const modelJsonUrl = `${BUCKET}${avatar.model}`
  await page.evaluate(async ({ modelJsonUrl, layout }) => {
    const { Live2DStage } = await import('/src/features/live2d/live2d-stage.ts')
    const box = document.getElementById('poster-stage')
    box.replaceChildren()
    globalThis.__posterStage?.destroy()
    const host = document.createElement('div')
    // `.live2d-host`'s own rules (live2d.css) without its loading opacity and tile background.
    host.style.cssText = 'position:absolute;inset:0;overflow:hidden;background:transparent'
    box.append(host)
    const stage = new Live2DStage(modelJsonUrl, layout, `${location.origin}/`, { holdStart: true })
    globalThis.__posterStage = stage
    await new Promise((resolve, reject) => {
      const check = () => stage.getStatus() === 'ready' ? resolve() : stage.getStatus() === 'error' ? reject(new Error(`Could not load ${modelJsonUrl}`)) : undefined
      stage.subscribe(check)
      check()
    })
    stage.attach(host)
    const canvas = host.querySelector('canvas')
    // `.live2d-canvas` (live2d.css); its CSS size is Pixi's own (autoDensity), so only these are set.
    Object.assign(canvas.style, { position: 'absolute', top: '50%', left: '50%', display: 'block', transform: 'translate(-50%, -50%)' })
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  }, { modelJsonUrl, layout: { scale: avatar.scale, offsetX: avatar.offsetX, offsetY: avatar.offsetY } })
  await page.waitForTimeout(300)
  const box = await page.locator('#poster-stage').boundingBox()
  const shot = await page.screenshot({ clip: box, omitBackground: true })
  const { one, two } = await page.evaluate(async ({ base64, width, height, quality }) => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    if (image.width !== width * 2 || image.height !== height * 2) throw new Error(`Capture is ${image.width}×${image.height}, expected ${width * 2}×${height * 2}.`)
    const encode = (scale) => {
      const canvas = document.createElement('canvas')
      canvas.width = width * scale
      canvas.height = height * scale
      const context = canvas.getContext('2d')
      context.imageSmoothingQuality = 'high'
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      return canvas.toDataURL('image/webp', quality).split(',')[1]
    }
    return { one: encode(1), two: encode(2) }
  }, { base64: shot.toString('base64'), width: STAGE[0], height: STAGE[1], quality: QUALITY })
  writeFileSync(`${outDir}${avatar.key}.webp`, Buffer.from(one, 'base64'))
  writeFileSync(`${outDir}${avatar.key}@2x.webp`, Buffer.from(two, 'base64'))
  manifest.avatars.push(avatar)
  console.log(`wrote ${outDir}${avatar.key}.webp, ${avatar.key}@2x.webp`)
}
writeFileSync(`${outDir}posters.json`, `${JSON.stringify(manifest, null, 2)}\n`)
console.log(`wrote ${outDir}posters.json`)
await browser.close()
