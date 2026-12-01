// Safety check for the service tour (홈 「사용법 보기」, src/features/tour): while it runs nothing real may happen.
// Walks the whole tour in a real browser and spies, for the whole run, on
//   - trusted-less (synthetic) click / pointerdown / pointerup / mousedown / mouseup / submit events,
//   - the app's API calls (the in-page transport is wrapped): any write, and any session / connection / event /
//     reaction / message / credit call — connectMate starts a session through these, and its screen is /connect/…,
//   - navigator.mediaDevices.getUserMedia, documentPictureInPicture.requestWindow, video requestPictureInPicture.
// Scenarios: the full tour, a slow tour chunk (the app must be locked while it loads, and skippable), a wrong `?tour`
// value, an empty mate list, a guest, the
// steps (the guide: the mascot and its bubble with the dots and 「그만보기 · 이전 · 다음」; 다음/이전 move a step), and
// 그만보기 / Esc / leaving by the address bar (inert, overflow and focus come back), and a new account's first signup
// (a first Kakao sign-in → terms → onboarding) starting the tour by itself once — not again once seen, and its end
// leading to the link the signup was headed for. It also checks, on every step, that
// the mascot and its bubble never cover the lit area or go off screen, and on the practice call never cover the dock,
// the chat or the mate's face.
//
// Needs the dev server in local mock mode and Playwright (not a project dependency):
//
//   npx vite --port 5231 --strictPort &
//   PLAYWRIGHT_MODULE=/path/to/node_modules/playwright/index.mjs \
//   PLAYWRIGHT_CHROMIUM=<installed Chromium, optional> \
//     node scripts/check-service-tour.mjs http://127.0.0.1:5231 [scenario …]
//
// Scenarios: full slow wrong-step empty guest steps tap no-minimode leave signup (default: all). Prints one line per check and exits
// with 1 when any fails.
/* global window, document, location, innerWidth, innerHeight, requestAnimationFrame, PopStateEvent, HTMLVideoElement, getComputedStyle -- page.evaluate / init script bodies run in the browser */

import { startWatchdog, warmUpDevServer } from './lib/browser-check-guard.mjs'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const [origin = 'http://127.0.0.1:5231', ...picked] = process.argv.slice(2)
const watchdog = startWatchdog('check-service-tour', Number(process.env.CHECK_TIMEOUT_MS) || 15 * 60_000)
const scenarios = picked.length ? picked : ['slow', 'wrong-step', 'empty', 'guest', 'steps', 'tap', 'no-minimode', 'leave', 'signup', 'full']
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined, args: ['--headless=new'] })
const failures = []
const check = (name, ok, detail = '') => {
  watchdog.step(name)
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failures.push(name)
}
/** The loading / no-mate panel, and the steps' guide bubble. */
const panel = '.service-tour-panel'
const guide = '.tour-guide-bubble'

/** Spies installed before the app runs. `emptyMates`: the home response lists no mates. */
function spies({ emptyMates = false } = {}) {
  return [({ emptyMates }) => {
    const spy = { events: [], api: [], media: 0, pip: 0, videoPip: 0 }
    window.__tourSpy = spy
    // Mock mode scopes localStorage under a prefix (local-demo/bootstrap.tsx): the page's own one, for the signup scenario.
    window.__rawLocal = window.localStorage
    for (const type of ['click', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'submit'])
      document.addEventListener(type, (event) => { if (!event.isTrusted) spy.events.push(`${type}:${String(event.target?.className ?? '').slice(0, 40)}`) }, true)
    const wrap = (fetcher) => async function (input, init) {
      const url = typeof input === 'string' ? input : input?.url ?? String(input)
      const method = String(init?.method ?? input?.method ?? 'GET').toUpperCase()
      spy.api.push(`${method} ${url}`)
      const response = await fetcher.call(this, input, init)
      if (emptyMates && /\/api\/backend\/home(\?|$)/.test(url) && response.ok) {
        const body = await response.clone().json()
        // The API envelope is { success, data }; since 11-25 the mate list is `mates`.
        const data = body && typeof body === 'object' && 'data' in body ? { ...body, data: { ...body.data, mates: [] } } : { ...body, mates: [] }
        return new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      return response
    }
    let current = wrap(window.fetch)
    Object.defineProperty(window, 'fetch', { configurable: true, get: () => current, set: (value) => { current = wrap(value) } })
    if (navigator.mediaDevices?.getUserMedia) {
      const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
      navigator.mediaDevices.getUserMedia = (...args) => { spy.media++; return original(...args) }
    }
    if (window.documentPictureInPicture) {
      const original = window.documentPictureInPicture.requestWindow.bind(window.documentPictureInPicture)
      window.documentPictureInPicture.requestWindow = (...args) => { spy.pip++; return original(...args) }
    }
    const videoPip = HTMLVideoElement.prototype.requestPictureInPicture
    HTMLVideoElement.prototype.requestPictureInPicture = function (...args) { spy.videoPip++; return videoPip.apply(this, args) }
  }, { emptyMates }]
}

async function open({ reducedMotion = false, emptyMates = false, slowTour = 0, noPip = false, viewport = { width: 1440, height: 900 } } = {}) {
  const context = await browser.newContext({ viewport, reducedMotion: reducedMotion ? 'reduce' : 'no-preference' })
  await context.addInitScript(...spies({ emptyMates }))
  // A browser without Document PiP (Safari, Firefox): the 미니 모드 step must not offer it.
  if (noPip) await context.addInitScript(() => { Object.defineProperty(window, 'documentPictureInPicture', { value: undefined, configurable: true }) })
  if (slowTour) {
    // A slow network for the tour controller's chunk only (dev: the module itself; production: its hashed chunk).
    await context.route(/\/(src\/features\/tour\/ServiceTour\.tsx|assets\/ServiceTour-[^/]+\.js)(\?|$)/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, slowTour))
      await route.continue()
    })
  }
  const page = await context.newPage()
  page.on('pageerror', (error) => console.log('  pageerror:', error.message))
  await page.goto(`${origin}/`, { waitUntil: 'networkidle' })
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear() })
  await page.goto(`${origin}/`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  return { context, page }
}

const spyOf = (page) => page.evaluate(() => window.__tourSpy)
/** Since the mark: what the tour may never do. */
async function nothingReal(page, label, since = { api: 0, events: 0 }) {
  const spy = await spyOf(page)
  const api = spy.api.slice(since.api)
  const forbidden = api.filter((line) => !/^(GET|HEAD) /.test(line) || /\/api\/[^ ]*\/(sessions?|connections?|events?|reactions?|messages?|credits?|study)\b/i.test(line))
  check(`${label}: no write and no session / connection / event / reaction / message / credit call`, forbidden.length === 0, forbidden.join(' | '))
  check(`${label}: no getUserMedia / PIP window / video PIP`, spy.media === 0 && spy.pip === 0 && spy.videoPip === 0, `media=${spy.media} pip=${spy.pip} videoPip=${spy.videoPip}`)
  const events = spy.events.slice(since.events)
  check(`${label}: no synthetic click / pointer / mouse / submit event`, events.length === 0, events.join(', '))
}
const mark = async (page) => { const spy = await spyOf(page); return { api: spy.api.length, events: spy.events.length } }
const lockState = (page) => page.evaluate(() => ({
  rootInert: document.getElementById('root')?.hasAttribute('inert') ?? false,
  anyInert: document.querySelectorAll('[inert]').length,
  overflow: document.documentElement.style.overflow,
  layer: document.querySelectorAll('.service-tour-layer').length,
}))
async function released(page, label) {
  const state = await lockState(page)
  check(`${label}: app released (no inert, page scrolls, no tour layer)`, state.anyInert === 0 && state.overflow !== 'hidden' && state.layer === 0, JSON.stringify(state))
}
async function startFromHome(page) {
  await page.locator('.mate-tutorial-trigger').click()
  await page.waitForSelector(`${guide} [data-tour-next]`, { timeout: 20000 })
}
async function nextUntil(page, test, limit = 40) {
  for (let i = 0; i < limit && !test(new URL(page.url())); i++) {
    await page.locator(`${guide} [data-tour-next]`).click()
    await page.waitForTimeout(250)
  }
}
const count = async (page) => {
  const text = await page.locator('.service-tour-count').innerText().catch(() => '')
  const [n, total] = text.split('/').map((value) => Number(value.trim()))
  return { n, total }
}

/**
 * The guide (the mascot and its bubble) against the lit area and the screen's sides, and on the practice call against
 * the dock, the chat and the mate's face (the middle of the stage, tour-steps.ts CALL_AVOID). Null while it is hidden.
 */
const guideOver = (page) => page.evaluate(() => {
  const shown = document.querySelector('.tour-guide[data-shown]')
  if (!shown || shown.dataset.layout === 'center') return null
  const parts = [...shown.querySelectorAll('.tour-guide-bubble, .tour-guide-mascot')].map((node) => node.getBoundingClientRect())
  const hit = (box, other) => box.left < other.right - 1 && other.left < box.right - 1 && box.top < other.bottom - 1 && other.top < box.bottom - 1
  const over = []
  const spot = document.querySelector('.service-tour-spot[data-spot]')?.getBoundingClientRect()
  // The 「대화·반응」 step lights the whole call (the mate, her line and the chat input together): the guide then sits on its
  // empty left edge, over the lit area by necessity.
  const wide = spot && spot.width * spot.height > innerWidth * innerHeight * 0.6
  if (spot && !wide && parts.some((box) => hit(box, spot))) over.push('lit area')
  if (parts.some((box) => box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight)) over.push('off screen')
  if (location.pathname.startsWith('/tour/call/')) {
    const rect = (selector) => document.querySelector(selector)?.getBoundingClientRect()
    const stage = rect('[data-tour="call-mate"] .connection-mate-figure')
    const face = stage && { left: stage.left + stage.width * 0.29, top: stage.top + stage.height * 0.2, right: stage.left + stage.width * 0.73, bottom: stage.top + stage.height * 0.72 }
    for (const [name, box] of [['dock', rect('[data-tour="call-dock"] .connection-controls')], ['chat', rect('#tour-call-chat')], ['face', face]]) {
      if (box && parts.some((part) => hit(part, box))) over.push(name)
    }
  }
  return over
})

// ── Scenarios ──────────────────────────────────────────────────────────────────────────────────────────────────────

async function slow() {
  const { context, page } = await open({ slowTour: 6000 })
  const since = await mark(page)
  await page.locator('.mate-tutorial-trigger').click()
  await page.waitForTimeout(400)
  const loading = await page.locator('.service-tour-loading').count()
  const state = await lockState(page)
  check('slow chunk: app is locked at once (inert, no scroll) while the tour loads', state.rootInert && state.overflow === 'hidden', JSON.stringify(state))
  check('slow chunk: a 「사용법 불러오는 중 · 그만보기」 panel shows', loading === 1)
  // Try the real 「연결하기」 (connectMate) and a card while it loads: nothing may happen.
  for (const selector of ['[data-tour="mate-card-connect"]', '.home-mate-card-link']) {
    const control = page.locator(selector).first()
    if (await control.count()) await control.click({ force: true, timeout: 2000 }).catch(() => {})
  }
  await page.waitForTimeout(600)
  check('slow chunk: the real screen did not react (still home, no /connect)', new URL(page.url()).pathname === '/', page.url())
  await nothingReal(page, 'slow chunk', since)
  // The loading panel's 그만보기 ends it.
  await page.locator('.service-tour-loading button', { hasText: '그만보기' }).click()
  await page.waitForTimeout(500)
  check('slow chunk: 그만보기 while loading ends the tour', !new URL(page.url()).searchParams.has('tour'), page.url())
  await released(page, 'slow chunk skip')
  // Esc while loading too.
  await page.locator('.mate-tutorial-trigger').click()
  await page.waitForTimeout(300)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
  check('slow chunk: Esc while loading ends the tour', !new URL(page.url()).searchParams.has('tour'), page.url())
  await released(page, 'slow chunk Esc')
  await context.close()
}

async function wrongStep() {
  const { context, page } = await open()
  await page.goto(`${origin}/records?tour=nope`, { waitUntil: 'networkidle' })
  await page.waitForSelector(`${guide} [data-tour-next]`, { timeout: 20000 })
  await page.waitForTimeout(800)
  const { n } = await count(page)
  check('wrong ?tour: starts over from the first step on home', n === 1 && new URL(page.url()).pathname === '/' && new URL(page.url()).searchParams.get('tour') === 'home-mates', page.url())
  await context.close()
}

async function empty() {
  const { context, page } = await open({ emptyMates: true })
  const trigger = page.locator('.mate-tutorial-trigger')
  check('no mates: 「사용법 보기」 is disabled', await trigger.isDisabled().catch(() => false))
  await page.goto(`${origin}/?tour=call-chat`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1500)
  const text = await page.locator(panel).innerText().catch(() => '')
  check('no mates: a direct tour link explains and offers to close (no wait, no /mates/ address)', /메이트/.test(text) && /닫기/.test(text) && !/\/mates\/(\?|$)/.test(page.url()), `${page.url()} | ${text.replace(/\n/g, ' ')}`)
  await page.locator(`${panel} button`, { hasText: '닫기' }).click()
  await page.waitForTimeout(500)
  check('no mates: 닫기 ends it', !new URL(page.url()).searchParams.has('tour'), page.url())
  await released(page, 'no mates')
  await context.close()
}

async function guest() {
  const { context, page } = await open()
  await page.locator('.header-avatar-btn').click()
  await page.locator('[data-account-logout]').first().click()
  await page.waitForURL(/\/login/, { timeout: 15000 })
  await page.goto(`${origin}/?tour=home-mates`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1500)
  check('guest: a tour link leads to login, no tour', /\/login/.test(page.url()) && (await page.locator('.service-tour-layer').count()) === 0, page.url())
  await released(page, 'guest')
  await context.close()
}

async function steps() {
  const { context, page } = await open()
  await startFromHome(page)
  const since = await mark(page)
  const first = await count(page)
  check('steps: the tour has 5 steps (메이트 선택, 대화·반응, 미니 모드, 친밀도·세계관, 마무리)', first.total === 5, `${first.n}/${first.total}`)
  check('steps: no separate control bar (the controls are under the line)', (await page.locator(panel).count()) === 0)
  await page.waitForSelector('.tour-guide[data-shown]', { timeout: 8000 }).catch(() => {})
  // The lit edge shows once the light's move has ended.
  await page.waitForSelector('.service-tour-spot[data-spot]', { timeout: 3000 }).catch(() => {})
  const parts = await page.evaluate(() => ({
    mascot: Math.round(document.querySelector('.tour-guide[data-shown] .tour-guide-mascot')?.getBoundingClientRect().height ?? 0),
    dots: document.querySelectorAll('.tour-guide-dots > li').length,
    current: [...document.querySelectorAll('.tour-guide-dots > li')].findIndex((dot) => dot.dataset.state === 'current'),
    say: Number.parseFloat(getComputedStyle(document.querySelector('.tour-guide-say')).fontSize),
    lit: Boolean(document.querySelector('.service-tour-spot[data-spot]')),
  }))
  check('steps: the mascot (large, 280px or more on home) and its bubble show, with one dot per step on the first', parts.mascot >= 280 && parts.dots === 5 && parts.current === 0, JSON.stringify(parts))
  check('steps: a bold title over the line, both in the bubble', await page.evaluate(() => {
    const title = document.querySelector('.tour-guide-title'), line = document.querySelector('.tour-guide-say')
    return Boolean(title && line && Number(getComputedStyle(title).fontWeight) >= 700 && /메이트/.test(title.textContent ?? ''))
  }))
  // On home only the mascot speaks: the attendance path's own 채린 line is hidden (one bubble only).
  check('steps: on home only the mascot speaks (the attendance path’s 채린 line is hidden)', !(await page.evaluate(() => [...document.querySelectorAll('.attendance-path-dialogue')].some((node) => node.checkVisibility({ visibilityProperty: true })))))
  check('steps: the line is at least 15px', parts.say >= 15, String(parts.say))
  check('steps: the first step lights its target', parts.lit)
  check('steps: 이전 is not offered on the first step', (await page.locator(`${guide} [data-tour-prev]`).count()) === 0)
  await page.locator(`${guide} [data-tour-next]`).click()
  // Right after 다음: the last step's ring, bubble and mascot are gone at once (none over the next screen while it draws).
  const between = await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve({
    ring: getComputedStyle(document.querySelector('.service-tour-spot')).opacity,
    guide: getComputedStyle(document.querySelector('.tour-guide')).opacity,
  }))))
  check('steps: on 다음 the old ring and guide vanish at once', Number(between.ring) === 0 && Number(between.guide) === 0, JSON.stringify(between))
  await page.waitForTimeout(1500)
  check('steps: 다음 goes on to the practice call', new URL(page.url()).pathname.startsWith('/tour/call/') && new URL(page.url()).searchParams.get('tour') === 'call-chat', page.url())
  await page.waitForTimeout(800)
  check('steps: on the practice call the guide keeps clear of the dock, the chat and the face', JSON.stringify(await guideOver(page)) === '[]', JSON.stringify(await guideOver(page)))
  const callMascot = await page.evaluate(() => Math.round(document.querySelector('.tour-guide[data-shown] .tour-guide-mascot')?.getBoundingClientRect().height ?? 0))
  check('steps: on the call the mascot shrinks to fit, not under 180px', callMascot >= 179, String(callMascot))
  await page.locator(`${guide} [data-tour-prev]`).click()
  await page.waitForTimeout(1500)
  check('steps: 이전 comes back to the first step', new URL(page.url()).pathname === '/' && new URL(page.url()).searchParams.get('tour') === 'home-mates', page.url())
  await nothingReal(page, 'steps', since)
  await context.close()
}

async function leave() {
  const { context, page } = await open()
  // Esc from the practice call: back home, focus on 「사용법 보기」.
  await startFromHome(page)
  await nextUntil(page, (url) => url.pathname.startsWith('/tour/call/'))
  await page.waitForTimeout(1500)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(700)
  check('Esc: back where the tour started', new URL(page.url()).pathname === '/' && !new URL(page.url()).searchParams.has('tour'), page.url())
  await released(page, 'Esc')
  check('Esc: focus back on 「사용법 보기」', await page.evaluate(() => document.activeElement?.classList.contains('mate-tutorial-trigger')))
  // 그만보기 from my mates.
  await startFromHome(page)
  await nextUntil(page, (url) => url.pathname === '/mates/me')
  await page.waitForTimeout(1500)
  await page.locator(`${guide} [data-tour-skip]`).click()
  await page.waitForTimeout(700)
  check('그만보기: back where the tour started', new URL(page.url()).pathname === '/' && !new URL(page.url()).searchParams.has('tour'), page.url())
  await released(page, '그만보기')
  check('그만보기: focus back on 「사용법 보기」', await page.evaluate(() => document.activeElement?.classList.contains('mate-tutorial-trigger')))
  // Leaving by history (the address without ?tour).
  await startFromHome(page)
  await nextUntil(page, (url) => url.pathname === '/mates/me')
  await page.waitForTimeout(1200)
  await page.evaluate(() => { window.history.pushState(null, '', '/records'); window.dispatchEvent(new PopStateEvent('popstate')) })
  await page.waitForTimeout(800)
  await released(page, 'route left')
  check('route left: focus is not lost in a removed layer', await page.evaluate(() => document.activeElement === document.body || document.body.contains(document.activeElement)))
  await context.close()
}

/** Onboarding (mock): fills step 1 and skips the invite code; resolves once the page has left /onboarding. */
async function finishOnboarding(page, next) {
  if (next !== undefined) await page.goto(`${origin}/onboarding${next ? `?next=${encodeURIComponent(next)}` : ''}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1500)
  const fill = async (selector, value) => { const field = page.locator(selector).first(); if (await field.count() && await field.isVisible()) await field.fill(value) }
  await fill('input[name="nickname"]', '투어')
  await fill('input[name="birthYear"]', '2000')
  await fill('input[name="birthMonth"]', '01')
  await fill('input[name="birthDay"]', '01')
  for (let i = 0; i < 8 && new URL(page.url()).pathname === '/onboarding'; i++) {
    const buttons = await page.locator('button:visible:not([disabled])').allInnerTexts()
    const pick = ['건너뛰기', '시작하기', '다음'].find((label) => buttons.some((text) => text.trim().startsWith(label)))
    if (pick) await page.locator('button:visible:not([disabled])', { hasText: pick }).first().click()
    await page.waitForTimeout(2500)
  }
  await page.waitForTimeout(2000)
}
/** The mock account needs onboarding again (as a new account would). */
const needOnboarding = (page) => page.evaluate(() => {
  const data = JSON.parse(window.__rawLocal.getItem('capsule-local-beta:v1'))
  data.onboardingRequired = true
  window.__rawLocal.setItem('capsule-local-beta:v1', JSON.stringify(data))
})
const seenKeys = (page) => page.evaluate(() => Object.keys(window.__rawLocal).filter((key) => key.includes('capsule-tour-seen:v1:')))

async function signup() {
  const { context, page } = await open()
  // A first Kakao sign-in (mock: a code starting with `new-`) → terms → onboarding.
  await page.evaluate((origin) => sessionStorage.setItem('capsule-kakao', JSON.stringify({ state: 's1', next: '/', redirect: `${origin}/oauth/kakao` })), origin)
  await page.goto(`${origin}/oauth/kakao?code=new-1&state=s1`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(2500)
  for (const box of await page.locator('input[type="checkbox"]:visible').all()) if (!(await box.isChecked())) await box.check({ force: true }).catch(() => {})
  await page.locator('button:visible', { hasText: '동의하고 시작하기' }).click()
  await page.waitForURL(/\/onboarding/, { timeout: 15000 }).catch(() => {})
  check('signup: a first Kakao sign-in goes through the terms to onboarding', new URL(page.url()).pathname === '/onboarding', page.url())
  await finishOnboarding(page)
  await page.waitForSelector(`${guide} [data-tour-next]`, { timeout: 15000 }).catch(() => {})
  check('signup: finishing onboarding starts the tour by itself', new URL(page.url()).searchParams.get('tour') === 'home-mates' && (await page.locator(guide).count()) === 1, page.url())
  await page.locator(`${guide} [data-tour-skip]`).click()
  await page.waitForTimeout(800)
  check('signup: 그만보기 goes where the signup was headed and marks the tour seen for this account', new URL(page.url()).pathname === '/' && !new URL(page.url()).searchParams.has('tour') && (await seenKeys(page)).length === 1, `${page.url()} ${JSON.stringify(await seenKeys(page))}`)
  await needOnboarding(page)
  await finishOnboarding(page, '')
  check('signup: once seen, onboarding does not start it again', !new URL(page.url()).searchParams.has('tour') && (await page.locator('.service-tour-layer').count()) === 0, page.url())
  // Not seen, headed for a link someone sent: the tour, then its end leads there.
  await page.evaluate(() => { for (const key of Object.keys(window.__rawLocal)) if (key.includes('capsule-tour-seen:v1:')) window.__rawLocal.removeItem(key) })
  await needOnboarding(page)
  await finishOnboarding(page, '/credits/invite')
  check('signup: with a link to go to, the tour starts first', new URL(page.url()).searchParams.get('tour') === 'home-mates', page.url())
  await nextUntil(page, (url) => url.searchParams.get('tour') === 'outro')
  await page.waitForSelector(`${guide} [data-tour-meet]`, { timeout: 10000 }).catch(() => {})
  await page.locator(`${guide} [data-tour-meet]`).click()
  await page.waitForTimeout(1200)
  check('signup: the tour’s end leads to that link', new URL(page.url()).pathname === '/credits/invite' && (await seenKeys(page)).length === 1, page.url())
  await released(page, 'signup')
  // An existing account just opening home: no tour.
  await page.goto(`${origin}/`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  check('signup: an existing account opening home gets no tour', (await page.locator('.service-tour-layer').count()) === 0)
  await context.close()
}

async function full({ reducedMotion = false } = {}) {
  const label = reducedMotion ? 'full (reduced motion)' : 'full'
  const { context, page } = await open({ reducedMotion })
  await startFromHome(page)
  const since = await mark(page)
  const covered = []
  const seen = new Set()
  for (let guard = 0; guard < 60; guard++) {
    const { n, total } = await count(page)
    if (!n) { await page.waitForTimeout(300); continue }
    if (seen.has(n)) { await page.waitForTimeout(300); continue }
    seen.add(n)
    await page.waitForSelector('.tour-guide[data-shown]', { timeout: 10000 }).catch(() => {})
    await page.waitForTimeout(reducedMotion ? 700 : 1600)
    const over = await guideOver(page)
    if (over?.length) covered.push(`${n}: ${over.join(', ')}`)
    if (n === total) break
    await page.locator(`${guide} [data-tour-next]`).click()
  }
  const { n, total } = await count(page)
  check(`${label}: reached the end (${n}/${total})`, n === total && total > 0)
  check(`${label}: every step showed its guide`, seen.size === total, [...seen].join(','))
  check(`${label}: the mascot and its bubble never cover the lit area, the screen edge, or the call's dock, chat and face`, covered.length === 0, covered.join(' ; '))
  check(`${label}: the last step is a card in the middle with the cheering mascot, the day’s credits and where the settings are`, await page.evaluate(() => {
    const card = document.querySelector('.tour-guide[data-shown][data-layout="center"] .tour-guide-bubble')?.getBoundingClientRect()
    return Boolean(card && Math.abs(card.left + card.width / 2 - innerWidth / 2) < 4 && document.querySelector('.tour-guide-mascot[data-pose="cheer"]') && /설정/.test([...document.querySelectorAll('.tour-guide-note')].map((node) => node.textContent).join(' ')) && /출석.*1,500/.test(document.querySelector('.tour-guide-note')?.textContent ?? ''))
  }))
  check(`${label}: never left for the real call screen`, !/\/connect\//.test(page.url()))
  await nothingReal(page, label, since)
  await page.locator(`${guide} button`, { hasText: '메이트 만나러 가기' }).click()
  await page.waitForTimeout(900)
  check(`${label}: 메이트 만나러 가기 closes it on the mate list`, !new URL(page.url()).searchParams.has('tour') && (await page.evaluate(() => document.activeElement?.id)) === 'mates-heading', page.url())
  await released(page, label)
  await context.close()
}

/** 「대화·반응」: the one thing the tour lets the user press — the practice mate's face (her small, local reaction). */
async function tap() {
  const { context, page } = await open()
  await startFromHome(page)
  const since = await mark(page)
  await nextUntil(page, (url) => url.searchParams.get('tour') === 'call-chat')
  await page.waitForSelector('.tour-mate-tap', { timeout: 15000 })
  await page.waitForTimeout(3500)
  const line = () => page.evaluate(() => document.querySelector('.call-dialogue-slot .call-dialogue-text, .call-dialogue-slot')?.textContent?.replace(/\s+/g, ' ') ?? '')
  const before = await line()
  const zone = await page.locator('.tour-mate-tap').boundingBox()
  const face = await page.evaluate(() => {
    const figure = document.querySelector('[data-tour="call-mate"] .connection-mate-figure')?.getBoundingClientRect()
    return figure && { left: figure.left + figure.width * 0.29, top: figure.top + figure.height * 0.2, width: figure.width * 0.44, height: figure.height * 0.52 }
  })
  check('tap: a press target sits over the mate’s face, no bigger', Boolean(zone && face) && Math.abs(zone.x - face.left) < 2 && Math.abs(zone.y - face.top) < 2 && Math.abs(zone.width - face.width) < 2 && Math.abs(zone.height - face.height) < 2, JSON.stringify({ zone, face }))
  check('tap: the bubble invites the press, and 다음 is still the primary action', await page.evaluate(() => /메이트를 눌러/.test(document.querySelector('.tour-guide-hint')?.textContent ?? '') && document.activeElement?.hasAttribute('data-tour-next')))
  await page.locator('.tour-mate-tap').click()
  await page.waitForTimeout(1600)
  const after = await line()
  check('tap: she answers with one of her lines in the dialogue box, and hops', after !== before && await page.evaluate(() => document.querySelector('.connection-mate-fallback-img')?.hasAttribute('data-bounce') === true), `${before} → ${after}`)
  check('tap: the ring that invited the press stops after the first one', await page.evaluate(() => document.querySelector('.tour-mate-tap')?.hasAttribute('data-pressed') === true))
  check('tap: the tour is still on its step (a press never moves it)', new URL(page.url()).searchParams.get('tour') === 'call-chat', page.url())
  await nothingReal(page, 'tap', since)
  // Only this step: the next one has no target, and the screen under the tour stays inert.
  await page.locator(`${guide} [data-tour-next]`).click()
  await page.waitForTimeout(1800)
  check('tap: the next step (미니 모드) has no press target', (await page.locator('.tour-mate-tap').count()) === 0 && new URL(page.url()).searchParams.get('tour') === 'call-minimode', page.url())
  check('tap: the screen under the tour stays inert', (await lockState(page)).rootInert)
  await nothingReal(page, 'tap (미니 모드)', since)
  await context.close()
}

/** A browser without Document PiP: the 미니 모드 step says where it works instead of offering it. */
async function noMinimode() {
  const { context, page } = await open({ noPip: true })
  await startFromHome(page)
  await nextUntil(page, (url) => url.searchParams.get('tour') === 'call-minimode')
  await page.waitForSelector('.tour-guide[data-shown]', { timeout: 10000 }).catch(() => {})
  const text = await page.locator('.tour-guide-say').innerText()
  check('no 미니 모드: the step names Chrome·Edge and does not offer it', /Chrome·Edge/.test(text) && !/켜면/.test(text), text)
  check('no 미니 모드: the dock’s button is dimmed (unavailable) and lit', await page.evaluate(() => document.querySelector('[data-tour="call-dock"] [data-action="pip"]')?.getAttribute('aria-disabled') === 'true') && (await page.locator('.service-tour-spot[data-spot]').count()) === 1)
  await context.close()
}

const run = { tap, 'no-minimode': noMinimode, slow, 'wrong-step': wrongStep, empty, guest, steps, signup, leave, full: async () => { await full(); await full({ reducedMotion: true }) } }
watchdog.step('warm-up')
await warmUpDevServer(browser, origin, ['/', '/mates/me', '/records', '/mates/chaerin'])
for (const name of scenarios) {
  watchdog.step(name)
  console.log(`— ${name}`)
  try {
    await run[name]()
  } catch (error) {
    check(`${name}: ran to the end`, false, error.message.split('\n')[0])
  }
}
await browser.close()
watchdog.stop()
console.log(failures.length ? `\n${failures.length} failed` : '\nall checks passed')
process.exit(failures.length ? 1 : 0)
