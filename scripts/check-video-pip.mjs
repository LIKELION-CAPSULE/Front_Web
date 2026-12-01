// Safari 미니 모드 스파이크 (docs/SAFARI_MINI_MODE_SPIKE.md): the call screen's video PiP on the local mock.
// - Chrome (`?safariPip=force`): the dock button opens a real video PiP window from the composed canvas, frames keep
//   coming at the chosen rate, her live model is in the picture, and the button closes it again.
// - WebKit (`?safariPip=1&pipLive=1`): Playwright's WebKit has no PiP at all (even for a file video), so this only
//   checks the drawing half — the live v2/Cubism canvas copied into the scene and streamed into the <video>.
// The PiP window itself in Safari (opening, staying live in the background, its buttons) is for a person to check.
//
//   VITE_DATA_SOURCE=mock npx vite --host 127.0.0.1 --port 5253 --strictPort &
//   PLAYWRIGHT_MODULE=<…/playwright/index.mjs> node scripts/check-video-pip.mjs http://127.0.0.1:5253 [chrome|webkit] [shots dir]
/* global document */
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const [origin = 'http://127.0.0.1:5253', which = 'chrome', shots] = process.argv.slice(2)
const failures = []
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} [${which}] ${name}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failures.push(name)
}
const browser = which === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome' })
const flag = which === 'webkit' ? 'safariPip=1&pipLive=1' : 'safariPip=force'

/** The picture going into the PiP window right now (the preview <video>), as PNG bytes, plus a few numbers. */
async function grab(page) {
  const data = await page.evaluate(() => {
    const video = document.querySelector('aside[aria-label*="진단"] video')
    if (!video || !video.videoWidth) return null
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth; canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')
    ctx.drawImage(video, 0, 0)
    return { url: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height }
  })
  return data
}
const stats = page => page.evaluate(() => document.querySelector('aside[aria-label*="진단"]')?.textContent ?? '')
const number = (text, label) => Number(new RegExp(`${label} (\\d+)`).exec(text)?.[1] ?? NaN)

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  page.on('pageerror', error => console.log(`[${which}] pageerror: ${error.message}`))
  await page.goto(`${origin}/`, { waitUntil: 'networkidle' })
  await page.evaluate(() => { localStorage.clear() })
  await page.goto(`${origin}/?${flag}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(2500)
  await page.locator('.home-mate-card--active').first().locator('.home-mate-card-enter').click()
  await page.waitForURL(/\/connect\/chaerin/)
  await page.waitForTimeout(6000)
  const panel = await stats(page)
  check('the diagnostics panel shows on the call screen (flag kept across navigation)', panel.includes('video PiP 스파이크'), panel.slice(0, 120))
  const first = await grab(page)
  check('the preview <video> gets frames from the canvas stream', Boolean(first), first ? `${first.width}x${first.height}` : 'no frames')
  if (first && shots) { mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, `${which}-closed.png`), Buffer.from(first.url.split(',')[1], 'base64')) }

  if (which === 'webkit') {
    const a = number(await stats(page), '그림')
    await page.waitForTimeout(2000)
    const b = number(await stats(page), '그림')
    check('pipLive: frames drawn at the chosen rate', b - a >= 30, `${b - a} frames in 2 s`)
    const button = page.getByRole('button', { name: '미니 모드(보기 전용)로 띄우기' })
    await button.click()
    await page.waitForTimeout(800)
    const after = await stats(page)
    check('PiP request in Playwright WebKit (expected to be refused: this build has no PiP)', /열기 실패|NotSupported/.test(after), after.match(/열기 실패[^\n]*/)?.[0] ?? after.slice(0, 160))
  } else {
    const button = page.getByRole('button', { name: '미니 모드(보기 전용)로 띄우기' })
    check('the dock offers 미니 모드(보기 전용)', await button.count() > 0)
    await button.click()
    await page.waitForTimeout(1500)
    const inPip = await page.evaluate(() => document.pictureInPictureElement?.tagName ?? null)
    check('a video PiP window opened from the button', inPip === 'VIDEO', String(inPip))
    const a = number(await stats(page), '그림')
    await page.waitForTimeout(3000)
    const text = await stats(page)
    const b = number(text, '그림')
    check('frames keep coming while open (24 fps target)', b - a >= 60, `${b - a} frames in 3 s`)
    check('status open', text.includes('상태 open'), text.match(/상태 \w+/)?.[0])
    const open = await grab(page)
    if (open && shots) writeFileSync(join(shots, `${which}-open.png`), Buffer.from(open.url.split(',')[1], 'base64'))
    // The visible page while PiP is open: her model on the call screen is driven by the PiP frames.
    if (shots) await page.screenshot({ path: join(shots, `${which}-page-open.png`) })
    await page.getByRole('button', { name: '미니 모드(보기 전용) 닫기' }).click()
    await page.waitForTimeout(800)
    const closed = await page.evaluate(() => document.pictureInPictureElement?.tagName ?? null)
    check('the button closes the PiP window', closed === null, String(closed))
    check('status back to idle', (await stats(page)).includes('상태 idle'))
  }
  await context.close()
} finally {
  await browser.close()
}
if (failures.length) { console.log(`${failures.length} failed`); process.exit(1) }
