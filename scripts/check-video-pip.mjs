// 미니 모드(보기 전용) (docs/SAFARI_MINI_MODE.md) on the call screen of the local mock.
// - Chrome (`?safariPip=force,debug`): nothing is made until the pointer comes to the dock; then the dock button opens a
//   real video PiP window, frames come at 15 fps with her live model, and closing releases the video and its stream.
// - WebKit (`?safariPip=debug`): Playwright's WebKit is chosen like Safari but has no PiP at all (even for a file
//   video), so this checks the drawing half — her live model in the picture, frames reaching the video — and that a
//   refused window says so.
// The window itself in Safari (its buttons, 말하기, staying live behind other apps) is for a person to check.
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
const flag = which === 'webkit' ? 'safariPip=debug' : 'safariPip=force,debug'

/** The picture going into the PiP window (the diagnostics preview of the same stream), as PNG. */
const grab = page => page.evaluate(() => {
  const video = document.querySelector('aside[aria-label*="진단"] video')
  if (!video || !video.videoWidth) return null
  const canvas = document.createElement('canvas')
  canvas.width = video.videoWidth; canvas.height = video.videoHeight
  canvas.getContext('2d').drawImage(video, 0, 0)
  return canvas.toDataURL('image/png')
})
const save = (data, name) => { if (data && shots) { mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, name), Buffer.from(data.split(',')[1], 'base64')) } }
const stats = page => page.evaluate(() => document.querySelector('aside[aria-label*="진단"]')?.textContent ?? '')
const number = (text, label) => Number(new RegExp(`${label} (\\d+)`).exec(text)?.[1] ?? NaN)
const sources = page => page.locator('.video-pip-host video').count()
/** Until the video has its source (`mse`: the finite video, `stream`: the live fallback), as the panel says. */
async function ready(page, ms = 12_000) {
  for (let waited = 0; waited < ms; waited += 250) {
    const source = /진단 · (mse|stream)/.exec(await stats(page))?.[1]
    if (source) return source
    await page.waitForTimeout(250)
  }
  return null
}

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
  await page.mouse.move(700, 200)
  await page.waitForTimeout(5000)
  check('chosen here: the dock offers 미니 모드(보기 전용)', await page.getByRole('button', { name: '미니 모드(보기 전용)로 띄우기' }).count() > 0)
  check('nothing is made before the pointer comes near the dock', await sources(page) === 0 && (await stats(page)).includes('스트림 없음'))
  const dock = page.locator('.connection-controls')
  const box = await dock.boundingBox()
  await page.mouse.move(box.x + 20, box.y + box.height / 2)
  await page.mouse.move(box.x + 40, box.y + box.height / 2)
  await page.waitForTimeout(500)
  check('near the dock: one source video in the page, behind the room', await sources(page) === 1)
  const source = await ready(page)
  check('the source is ready (WebKit: the finite MSE video)', which === 'webkit' ? source === 'mse' : Boolean(source), String(source))
  const a = number(await stats(page), '그림')
  await page.waitForTimeout(2000)
  const text = await stats(page)
  check('debug: her live model drawn while warming (diagnostics)', number(text, '그림') - a >= 20, `${number(text, '그림') - a} frames in 2 s`)
  // Headless WebKit composites nothing, so its MSE video reports few presented frames (about 4 a second).
  check('frames reach the video', number(text, '영상') > (which === 'webkit' ? 3 : 10), text.match(/영상 \d+/)?.[0])
  save(await grab(page), `${which}-scene.png`)

  const button = page.getByRole('button', { name: '미니 모드(보기 전용)로 띄우기' })
  await button.click()
  await page.waitForTimeout(1500)
  if (which === 'webkit') {
    const notice = await page.locator('.connection-floating-notices').textContent().catch(() => '')
    check('a refused window says so (Playwright WebKit has no PiP)', /열지 못했어요/.test(notice ?? ''), notice ?? '')
  } else {
    check('a video PiP window opened from the button', await page.evaluate(() => document.pictureInPictureElement?.tagName ?? null) === 'VIDEO')
    const announced = await page.locator('p.sr-only[role="status"]').allTextContents()
    check('opening is announced', announced.some(line => line.includes('열었어요')), announced.join(' | '))
    const notice = await page.locator('.connection-floating-notices').textContent().catch(() => '')
    check('the one-line hint shows while open', /보기만 할 수 있어요/.test(notice ?? ''), notice ?? '')
    const b = number(await stats(page), '그림')
    await page.waitForTimeout(3000)
    const c = number(await stats(page), '그림')
    check('24 fps while open', c - b >= 60 && c - b <= 80, `${c - b} frames in 3 s`)
    save(await grab(page), `${which}-open.png`)
    await page.getByRole('button', { name: '미니 모드(보기 전용) 닫기' }).click()
    await page.waitForTimeout(800)
    check('the button closes the window', await page.evaluate(() => document.pictureInPictureElement) === null)
    check('closed: the source video and its stream are released', await sources(page) === 0 && (await stats(page)).includes('스트림 없음'))
    const closed = await page.locator('p.sr-only[role="status"]').allTextContents()
    check('closing is announced', closed.some(line => line.includes('닫았어요')), closed.join(' | '))
    // Opened again from the dock (the pointer is still on it).
    await page.mouse.move(box.x + 60, box.y + box.height / 2)
    await ready(page)
    await button.click()
    await page.waitForTimeout(1200)
    check('opens again after a close', await page.evaluate(() => document.pictureInPictureElement?.tagName ?? null) === 'VIDEO')
    // The call ends while open: everything goes.
    await page.goto(`${origin}/`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(800)
    check('leaving the call closes the window', await page.evaluate(() => document.pictureInPictureElement) === null)
  }
  await context.close()
} finally {
  await browser.close()
}
if (failures.length) { console.log(`${failures.length} failed`); process.exit(1) }
