// Layout check of the loading skeletons: does each skeleton sit where the real screen will (docs/DESIGN_SYSTEM.md 7.1)?
// For every screen it holds the skeleton on screen (a delay on the mock's endpoints, or on the lazy chunk of the route),
// records the boxes of the screen's landmarks, lets the real screen replace it, and prints how far each landmark moved
// (y and height, in px; the x and the width are only shown). A landmark that moves more than TOL (default 2) fails.
// Manual check (not part of CI): it needs the dev server in local mock mode and Playwright (not a project dependency).
//
//   VITE_DATA_SOURCE=mock npx vite --host 127.0.0.1 --port 5268 --strictPort &
//   PLAYWRIGHT_MODULE=/path/to/node_modules/playwright/index.mjs \
//   PLAYWRIGHT_CHROMIUM=<installed Chromium or Chrome, optional> \
//     npm run check:skeleton-layout -- http://127.0.0.1:5268 [screen ...]
//
// Env: VIEWPORTS="1280x720,1440x900,1920x1080" (default), TOL=2. Screens: home mymates records credits invite record
// onboarding notifications settings-profile settings-terms. Exits with 1 when a landmark moves more than TOL.
/* global window, history, location, PopStateEvent -- page.evaluate bodies run in the browser */

import fs from 'node:fs'
import { startWatchdog, warmUpDevServer } from './lib/browser-check-guard.mjs'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const args = process.argv.slice(2)
const origin = args.find((arg) => arg.startsWith('http')) ?? 'http://127.0.0.1:5268'
const only = args.filter((arg) => !arg.startsWith('http'))
const TOL = Number(process.env.TOL ?? 2)
const viewports = (process.env.VIEWPORTS ?? '1280x720,1440x900,1920x1080').split(',').map((value) => value.split('x').map(Number))
const state = fs.readFileSync(new URL('./fixtures/skeleton-layout-state.json', import.meta.url), 'utf8')
const onboardingState = JSON.stringify({ ...JSON.parse(state), onboardingRequired: true })
const watchdog = startWatchdog('check-skeleton-layout')

const spa = (path) => (page) => page.evaluate((to) => { history.pushState({}, '', to); window.dispatchEvent(new PopStateEvent('popstate')) }, path)
const header = { credit: '.credit-chip', bell: '.notification-bell', avatar: '.header-avatar-btn' }

/**
 * route · skeleton (a selector only the skeleton has) · delays (mock endpoint regexps → ms) · chunkDelays (a lazy module's file name → ms) · from (open this first, then
 * `nav`) · ready (the real screen is there) · settleMs (a dialog's entrance: compare after it) · landmarks (selector →
 * checked: only landmarks whose size does not depend on the data are listed) · yOnly (landmarks whose height is the data's,
 * like the activity list's: only their top is checked).
 */
const SCREENS = {
  home: { skeleton: '[data-loading-screen=home]', route: '/', delays: { '/home': 1500 }, ready: '.home-mate-grid a', landmarks: { ...header, title: '.home-hero-title', sub: '.home-hero-sub', cta: '.home-hero-cta', heading: '.home-section-heading', grid: '.home-mate-grid' } },
  mymates: { skeleton: '.my-mates-skeleton-switcher', route: '/mates/me', delays: { '/mates/me': 1500, '/records': 1500 }, ready: '.mate-game-affinity', landmarks: { ...header, info: '.my-mates-info', total: '.mate-game-total', affinity: '.mate-game-affinity', recent: '.mate-game-recent', actions: '.my-mates-actions' } },
  records: { skeleton: '.records-skeleton-comment', route: '/records', delays: { '/records': 1500, '/mates/me': 1500 }, ready: '.records-board-block .contribution-legend', settle: 4500, landmarks: { ...header, toolbar: '.records-toolbar', chips: '.records-mate-chips', overview: '.records-overview', summary: '.records-summary-grid', board: '.records-board-block', grid: '.contribution-grid', dayHead: '.records-day-head' } },
  credits: { skeleton: '.credits-stage--skeleton', route: '/credits', delays: { '/credits': 1500, '/credits/transactions': 1500 }, ready: '.credits-stage:not(.credits-stage--skeleton)', landmarks: { ...header, intro: '.credits-intro', stage: '.credits-stage', activity: '.credits-activity', title: '.credits-activity-title' }, yOnly: ['activity'] },
  invite: { skeleton: '.invite-skeleton-art', route: '/credits/invite', delays: { '/referrals/me': 1500, '/referrals': 1500 }, ready: '.invite-code-panel', landmarks: { ...header, hero: '.invite-hero', progress: '.invite-progress', code: '.invite-code-panel', friends: '.invite-friends' } },
  record: { skeleton: '.capsule-skeleton-quote', from: '/', fromReady: '.home-mate-grid a', nav: spa('/connections/915625569'), chunkDelays: { ConnectionRecordPage: 1500 }, ready: '.capsule-record-head', settle: 5500, landmarks: { stack: '.capsule-record-stack', brand: '.capsule-record-brand-row', head: '.capsule-record-head', time: '.capsule-record-time', chips: '.capsule-record-chips', affinity: '.capsule-record-affinity', actions: '.capsule-record-actions', quote: '.capsule-record-quote' } },
  onboarding: { skeleton: '[data-loading-screen=onboarding]', route: '/onboarding', state: onboardingState, delays: { '/avatars': 1500 }, ready: '.onboarding-panel input', landmarks: { arc: '.avatar-arc', stage: '.avatar-picker-stage', name: '.avatar-picker-name', greeting: '.avatar-picker-greeting', panel: '.onboarding-panel', title: '.onboarding-title', input: '.onboarding-skeleton-input, .onboarding-panel .form-input', button: '.onboarding-primary' } },
  notifications: { skeleton: '.notification-list [aria-busy]', from: '/', fromReady: '.home-mate-grid a', delays2: { '/notifications': 1800 }, nav: (page) => page.click('.notification-bell-button'), ready: '.notification-items:not([aria-busy])', landmarks: { panel: '.notification-panel', list: '.notification-list', item1: '.notification-items > li:nth-child(1)', item2: '.notification-items > li:nth-child(2)', item3: '.notification-items > li:nth-child(3)' } },
  'settings-profile': { skeleton: '[data-account-loading]', from: '/', fromReady: '.home-mate-grid a', delays2: { '/avatars': 1800 }, chunkDelays: { AccountSettingsDialog: 2500, ProfileEditor: 800, AvatarDial: 800 }, nav: (page) => page.click('.header-avatar-btn'), ready: '.profile-editor .avatar-picker-stage, .profile-editor .avatar-dial', settleMs: 600, settle: 2500,
    landmarks: { window: '.account-settings-window', sidebar: '.account-settings-sidebar', tab1: '.account-settings-menu > :nth-child(1)', tab4: '.account-settings-menu > :nth-child(4)', logout: '.account-settings-logout', side: '.profile-editor-side', panel: '.profile-editor-panel', title: '.profile-editor-title', input: '.profile-editor-panel .account-skeleton-input, .profile-editor-panel .form-input', save: '.account-skeleton-save, .profile-editor-save' } },
  'settings-terms': { skeleton: '[data-account-terms] .settings-rows[aria-hidden]', from: '/', fromReady: '.home-mate-grid a', delays2: { '/terms': 2500 }, nav: async (page) => { await spa('/?account=settings')(page); await page.waitForSelector('.account-settings-main-scroll .settings-row'); await page.click('[data-account-view=terms]') }, ready: '[data-account-terms] ul:not([aria-hidden])', settle: 1500, settleMs: 300,
    landmarks: { terms: '[data-account-terms]', list: '[data-account-terms] .settings-rows', row1: '[data-account-terms] .settings-rows > li:nth-child(1)', row4: '[data-account-terms] .settings-rows > li:nth-child(4)' } },
}

/** In the page: the landmarks' boxes each frame (when one changes) and whether the skeleton (its marker) is on screen. */
const tracker = (landmarks, marker) => `(() => {
  const LM = ${JSON.stringify(landmarks)}
  window.__frames = []
  let last = ''
  const tick = () => {
    const rects = {}
    for (const [key, selector] of Object.entries(LM)) {
      const element = document.querySelector(selector)
      const box = element?.getBoundingClientRect()
      rects[key] = box && (box.width || box.height) ? [box.x, box.y, box.width, box.height].map((value) => Math.round(value * 2) / 2) : null
    }
    const up = Boolean(document.querySelector(${JSON.stringify(marker)}))
    const signature = JSON.stringify([rects, up])
    if (signature !== last) { last = signature; window.__frames.push({ t: Date.now(), rects, up }) }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
})()`

async function check(browser, name, screen, [width, height]) {
  const context = await browser.newContext({ viewport: { width, height }, permissions: ['camera', 'microphone'] })
  await context.addInitScript((seed) => { try { if (!localStorage.getItem('capsule-local-beta:v1')) localStorage.setItem('capsule-local-beta:v1', seed) } catch { /* Storage blocked. */ } }, screen.state ?? state)
  await context.addInitScript(tracker(screen.landmarks, screen.skeleton))
  // Extra latency on the mock transport (it replaces fetch in the page; wrap whatever gets assigned).
  await context.addInitScript((delays) => {
    window.__delays = delays
    let real = window.fetch
    const wrapped = async (input, init) => {
      const path = new URL(input instanceof Request ? input.url : String(input), location.origin).pathname.replace(/^\/api\/backend/, '')
      for (const [pattern, ms] of Object.entries(window.__delays)) if (new RegExp(`^${pattern}$`).test(path)) await new Promise((resolve) => setTimeout(resolve, ms))
      return real(input, init)
    }
    Object.defineProperty(window, 'fetch', { configurable: true, get: () => wrapped, set: (value) => { real = value } })
  }, screen.delays ?? {})
  const holding = { on: false }
  if (screen.chunkDelays) {
    await context.route(/\/src\/(pages|features)\/.*\.(tsx|ts|css)(\?|$)/, async (route) => {
      const hit = Object.entries(screen.chunkDelays).find(([file]) => route.request().url().includes(file))
      if (hit && holding.on) await new Promise((resolve) => setTimeout(resolve, hit[1]))
      await route.continue()
    })
  }
  const page = await context.newPage()
  try {
    await page.goto(origin + (screen.from ?? screen.route), { waitUntil: 'commit' })
    if (screen.from) {
      await page.waitForSelector(screen.fromReady, { state: 'visible', timeout: 60_000 })
      await page.waitForTimeout(600)
      await page.evaluate((delays) => { window.__delays = delays }, screen.delays2 ?? {})
      holding.on = true
      await screen.nav(page)
    }
    await page.waitForSelector(screen.ready, { state: 'visible', timeout: 60_000 })
    await page.waitForTimeout(screen.settle ?? 2200)
    const frames = await page.evaluate(() => window.__frames)
    const final = frames[frames.length - 1]
    // The skeleton: the last frame with its marker on screen (a dialog: once its entrance is over).
    const shown = frames.filter((frame) => frame.up)
    const rows = []
    for (const [key] of Object.entries(screen.landmarks)) {
      const live = shown.filter((frame) => frame.rects[key])
      let skeleton = live[live.length - 1]
      if (skeleton && screen.settleMs) {
        const target = live[0].t + screen.settleMs
        skeleton = [...live].reverse().find((frame) => frame.t <= target) ?? live[0]
      }
      const before = skeleton?.rects[key]
      const after = final.rects[key]
      if (!before || !after) { rows.push({ key, missing: before ? 'final' : 'skeleton' }); continue }
      rows.push({ key, dy: after[1] - before[1], dh: after[3] - before[3], dx: after[0] - before[0], dw: after[2] - before[2] })
    }
    return rows
  } finally { await context.close() }
}

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined,
  args: ['--headless=new', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
})
await warmUpDevServer(browser, origin, ['/', '/mates/me', '/records', '/credits', '/credits/invite', '/connections/915625569'])
const failures = []
for (const [name, screen] of Object.entries(SCREENS)) {
  if (only.length && !only.includes(name)) continue
  for (const viewport of viewports) {
    watchdog.step(`${name} ${viewport.join('x')}`)
    let rows
    try { rows = await check(browser, name, screen, viewport) } catch (error) { console.log(`FAIL ${name} ${viewport.join('x')} — ${String(error).split('\n')[0]}`); failures.push(name); continue }
    const bad = rows.filter((row) => row.missing || Math.abs(row.dy) > TOL || (!screen.yOnly?.includes(row.key) && Math.abs(row.dh) > TOL))
    const label = `${name} ${viewport.join('x')}`
    console.log(`${bad.length ? 'FAIL' : 'ok  '} ${label}${bad.length ? '' : ' — all landmarks within ±' + TOL + 'px'}`)
    for (const row of bad) console.log(`       ${row.key}: ${row.missing ? `no box in the ${row.missing}` : `Δy ${row.dy}  Δh ${row.dh}  (Δx ${row.dx}, Δw ${row.dw})`}`)
    if (bad.length) failures.push(label)
  }
}
watchdog.stop()
await browser.close()
process.exit(failures.length ? 1 : 0)
