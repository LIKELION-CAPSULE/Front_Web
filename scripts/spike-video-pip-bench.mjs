// Safari 미니 모드 스파이크 (docs/SAFARI_MINI_MODE_SPIKE.md): video PiP 대체안이 기대는 브라우저 기능을
// Playwright WebKit·Chrome에서 실제로 재 본다. 진짜 PiP 창(띄우기, 백그라운드에서 계속 갱신되는지, 창의 버튼)은
// 자동화로 확인할 수 없어 사용자의 Safari에서 본다 (프로토타입 `?safariPip=1`의 진단 패널).
//
//   PLAYWRIGHT_MODULE=<…/playwright/index.mjs> node scripts/spike-video-pip-bench.mjs [webkit|chrome|both] [out.json]
/* global document, window, HTMLCanvasElement, HTMLVideoElement, OffscreenCanvas, Worker, CanvasCaptureMediaStreamTrack, requestAnimationFrame, MediaRecorder */
import { createServer } from 'node:http'
import { writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

/**
 * Cumulative CPU seconds of the browser under test: every process under this one, plus Playwright WebKit's XPC
 * processes (WebContent / GPU / Networking), which macOS starts under launchd, not under the browser.
 */
function treeCpuSeconds() {
  const rows = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,time=,comm=']).toString().trim().split('\n').map(line => line.trim().split(/\s+/))
  const children = new Map()
  for (const [pid, ppid, time, ...comm] of rows) {
    const parent = comm.join(' ').includes('ms-playwright/webkit') && ppid === '1' ? String(process.pid) : ppid
    if (!children.has(parent)) children.set(parent, []); children.get(parent).push({ pid, time })
  }
  const parse = time => { const [d, rest] = time.includes('-') ? time.split('-') : ['0', time]; return rest.split(':').map(Number).reduce((a, v) => a * 60 + v, 0) + Number(d) * 86400 }
  let total = 0
  const stack = [String(process.pid)]
  while (stack.length) for (const child of children.get(stack.pop()) ?? []) { total += parse(child.time); stack.push(child.pid) }
  return total
}

const { webkit, chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const which = process.argv[2] ?? 'both'
const outPath = process.argv[3]

/** Runs in the page: everything the video PiP fallback needs, measured. */
async function bench() {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
  const video = document.createElement('video')
  const out = { userAgent: navigator.userAgent }
  out.support = {
    captureStream: typeof HTMLCanvasElement.prototype.captureStream === 'function',
    requestFrame: typeof CanvasCaptureMediaStreamTrack !== 'undefined' && 'requestFrame' in CanvasCaptureMediaStreamTrack.prototype,
    requestPictureInPicture: typeof video.requestPictureInPicture === 'function',
    pictureInPictureEnabled: document.pictureInPictureEnabled ?? null,
    webkitSetPresentationMode: typeof video.webkitSetPresentationMode === 'function',
    webkitSupportsPresentationModePip: typeof video.webkitSupportsPresentationMode === 'function' ? video.webkitSupportsPresentationMode('picture-in-picture') : null,
    documentPictureInPicture: 'documentPictureInPicture' in window,
    mediaSession: 'mediaSession' in navigator,
    requestVideoFrameCallback: 'requestVideoFrameCallback' in HTMLVideoElement.prototype,
    offscreenCanvas: typeof OffscreenCanvas === 'function',
    offscreenWebgl: (() => { try { return Boolean(new OffscreenCanvas(1, 1).getContext('webgl')) } catch { return false } })(),
    transferControlToOffscreen: 'transferControlToOffscreen' in HTMLCanvasElement.prototype,
  }

  // A WebGL "model" canvas like the stage's (Pixi / v2 player: preserveDrawingBuffer false, alpha).
  const gl = document.createElement('canvas')
  document.body.append(gl)
  const g = gl.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: false })
  out.support.webglPreserveDrawingBufferDefault = g.getContextAttributes().preserveDrawingBuffer
  const vs = g.createShader(g.VERTEX_SHADER)
  g.shaderSource(vs, 'attribute vec2 p; uniform float t; void main(){ float a=t; gl_Position=vec4(p.x*cos(a)-p.y*sin(a), p.x*sin(a)+p.y*cos(a),0.,1.); }')
  g.compileShader(vs)
  const fs = g.createShader(g.FRAGMENT_SHADER)
  g.shaderSource(fs, 'precision mediump float; void main(){ gl_FragColor=vec4(0.2,0.8,0.4,1.); }')
  g.compileShader(fs)
  const prog = g.createProgram(); g.attachShader(prog, vs); g.attachShader(prog, fs); g.linkProgram(prog); g.useProgram(prog)
  const tris = new Float32Array(6 * 600).map(() => Math.random() * 1.6 - 0.8)
  const buf = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, buf); g.bufferData(g.ARRAY_BUFFER, tris, g.STATIC_DRAW)
  const loc = g.getAttribLocation(prog, 'p'); g.enableVertexAttribArray(loc); g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0)
  const tLoc = g.getUniformLocation(prog, 't')
  const drawGl = now => {
    g.viewport(0, 0, gl.width, gl.height)
    g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT)
    g.uniform1f(tLoc, now / 1000)
    g.drawArrays(g.TRIANGLES, 0, 1800)
  }

  // A room picture stand-in (drawn once, like a decoded <img>).
  const room = document.createElement('canvas')
  room.width = 1200; room.height = 800
  const rc = room.getContext('2d')
  const grad = rc.createLinearGradient(0, 0, 1200, 800); grad.addColorStop(0, '#f7d9c4'); grad.addColorStop(1, '#8fb3d9')
  rc.fillStyle = grad; rc.fillRect(0, 0, 1200, 800)

  const comp = document.createElement('canvas')
  document.body.append(comp)
  const ctx = comp.getContext('2d')
  const line = '오늘은 수학 3단원까지 같이 해 보자. 모르는 문제 있으면 바로 말해 줘, 내가 옆에서 같이 볼게!'
  const roundRect = (x, y, w, h, r) => { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h) }
  const wrap = (text, width) => {
    const lines = []; let current = ''
    for (const ch of text) { if (ctx.measureText(current + ch).width > width && current) { lines.push(current); current = ch } else current += ch }
    if (current) lines.push(current)
    return lines
  }
  const composite = (w, h, s, now) => {
    ctx.setTransform(s, 0, 0, s, 0, 0)
    ctx.drawImage(room, 0, 0, w, h)
    ctx.drawImage(gl, 0, 0, gl.width, gl.height, 0, 0, w, h)
    ctx.fillStyle = 'rgba(20,20,30,.55)'; roundRect(10, 10, 150, 30, 15); ctx.fill()
    ctx.fillStyle = '#fff'; ctx.font = '600 14px system-ui'; ctx.fillText('채린 · EP.01', 22, 30)
    ctx.fillStyle = 'rgba(255,255,255,.4)'; roundRect(10, 48, 120, 6, 3); ctx.fill()
    ctx.fillStyle = '#7ad38f'; roundRect(10, 48, 80, 6, 3); ctx.fill()
    ctx.font = '15px system-ui'
    const lines = wrap(line, w - 48).slice(0, 3)
    ctx.fillStyle = 'rgba(255,255,255,.92)'; roundRect(12, h - 24 - lines.length * 21, w - 24, lines.length * 21 + 14, 12); ctx.fill()
    ctx.fillStyle = '#222'; lines.forEach((text, i) => ctx.fillText(text, 24, h - 10 - (lines.length - i) * 21 + 12))
    ctx.fillStyle = (now / 400) % 2 < 1 ? '#3bb273' : '#9be0b5'; ctx.beginPath(); ctx.arc(w - 20, 25, 6, 0, Math.PI * 2); ctx.fill()
  }
  const pixel = (source, x, y) => {
    const probe = document.createElement('canvas'); probe.width = 1; probe.height = 1
    const pc = probe.getContext('2d'); pc.drawImage(source, x, y, 1, 1, 0, 0, 1, 1)
    return [...pc.getImageData(0, 0, 1, 1).data]
  }

  console.log('step: readback')
  // 1) WebGL readback: drawImage of a preserveDrawingBuffer:false canvas, in the same task vs after the frame.
  gl.width = 64; gl.height = 64
  g.viewport(0, 0, 64, 64); g.clearColor(0, 1, 0, 1); g.clear(g.COLOR_BUFFER_BIT)
  const sameTask = pixel(gl, 32, 32)
  g.clearColor(1, 0, 0, 1); g.clear(g.COLOR_BUFFER_BIT)
  await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 50)))
  const afterFrame = pixel(gl, 32, 32)
  out.readback = { sameTaskRGBA: sameTask, sameTaskOk: sameTask[1] > 200, afterFrameRGBA: afterFrame, afterFrameOk: afterFrame[0] > 200 }

  console.log('step: cost')
  // 2) Cost per composed frame (main thread: GL draw + drawImage(WebGL) + 2D overlays + requestFrame).
  out.cost = []
  for (const [w, h] of [[320, 400], [480, 600]]) {
    for (const s of [1, 2]) {
      gl.width = w * s; gl.height = h * s
      comp.width = w * s; comp.height = h * s
      const stream = comp.captureStream(0)
      const track = stream.getVideoTracks()[0]
      // WebKit clamps performance.now() to 1 ms, so time a batch of frames and divide.
      const frameCount = 90
      let glTotal = 0
      const start = performance.now()
      for (let i = 0; i < frameCount; i++) {
        const now = performance.now()
        drawGl(now)
        glTotal += performance.now() - now
        composite(w, h, s, now)
        track.requestFrame?.()
      }
      const mean = (performance.now() - start) / frameCount
      // Force the GPU pipeline to finish once, to see the work the browser defers (GPU-backed 2D canvas).
      const flushStart = performance.now(); ctx.getImageData(0, 0, 1, 1); const flush = performance.now() - flushStart
      track.stop()
      await wait(20)
      out.cost.push({ css: `${w}x${h}`, scale: s, buffer: `${w * s}x${h * s}`, meanMsPerFrame: +mean.toFixed(3), glMeanMs: +(glTotal / frameCount).toFixed(3), syncFlushMs: +flush.toFixed(2),
        mainThreadPctAt: { 15: +(mean * 15 / 10).toFixed(2), 24: +(mean * 24 / 10).toFixed(2), 30: +(mean * 30 / 10).toFixed(2) } })
    }
  }
  // For the process CPU sampling (node side): one loop at a size and fps, GL only or GL + composite + capture.
  window.__loop = async ({ w, h, s, fps, compose, ms }) => {
    gl.width = w * s; gl.height = h * s; comp.width = w * s; comp.height = h * s
    const stream = compose ? comp.captureStream(0) : null
    const track = stream?.getVideoTracks()[0]
    const v = stream ? document.createElement('video') : null
    if (v) { v.muted = true; v.playsInline = true; v.srcObject = stream; v.style.cssText = 'position:fixed;right:0;bottom:0;width:64px;height:80px'; document.body.append(v); void v.play().catch(() => {}) }
    let frames = 0
    const timer = setInterval(() => { const now = performance.now(); drawGl(now); if (compose) { composite(w, h, s, now); track.requestFrame?.() } frames++ }, 1000 / fps)
    await wait(ms)
    clearInterval(timer); track?.stop(); v?.remove()
    return frames
  }

  console.log('step: delivery')
  // 3) Does a <video> fed by canvas.captureStream get frames (rVFC / playback quality), muted + playsinline autoplay?
  gl.width = 640; gl.height = 800; comp.width = 640; comp.height = 800
  const frames = async (mode, ms = 2000) => {
    const stream = mode === 'manual' ? comp.captureStream(0) : comp.captureStream(30)
    const track = stream.getVideoTracks()[0]
    const v = document.createElement('video')
    v.muted = true; v.playsInline = true; v.autoplay = true; v.setAttribute('playsinline', '')
    v.style.cssText = 'position:fixed;width:2px;height:2px;opacity:0;pointer-events:none'
    document.body.append(v)
    v.srcObject = stream
    let playError = null
    try { await Promise.race([v.play(), wait(3000).then(() => { throw new Error('play() did not settle in 3 s') })]) } catch (error) { playError = String(error) }
    let rvfc = 0
    if (v.requestVideoFrameCallback) { const count = () => { rvfc++; v.requestVideoFrameCallback(count) }; v.requestVideoFrameCallback(count) }
    let drawn = 0
    const start = performance.now()
    const timer = setInterval(() => { const now = performance.now(); drawGl(now); composite(320, 400, 2, now); if (mode === 'manual') track.requestFrame?.(); drawn++ }, 1000 / 30)
    await wait(ms)
    clearInterval(timer)
    const quality = v.getVideoPlaybackQuality?.()
    const result = { mode, playError, readyState: v.readyState, videoWidth: v.videoWidth, videoHeight: v.videoHeight, drawn, rvfcFrames: rvfc, totalVideoFrames: quality?.totalVideoFrames ?? null, seconds: +((performance.now() - start) / 1000).toFixed(2) }
    track.stop(); v.remove()
    return result
  }
  out.delivery = [await frames('auto'), await frames('manual')]
  return out
}

/** Runs in the page while it is hidden (another tab in front): which clocks keep ticking. */
async function hiddenClocks(ms) {
  const state = { visibility: document.visibilityState, hidden: document.hidden }
  let raf = 0; let interval = 0; let worker = 0
  const stopAt = performance.now() + ms
  const loop = () => { raf++; if (performance.now() < stopAt) requestAnimationFrame(loop) }
  requestAnimationFrame(loop)
  const timer = setInterval(() => { interval++ }, 1000 / 15)
  const code = 'let t=0; onmessage=e=>{ if(e.data==="stop"){clearInterval(t);return} t=setInterval(()=>postMessage(0), e.data) }'
  const w = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })))
  w.onmessage = () => { worker++ }
  w.postMessage(1000 / 15)
  await new Promise(resolve => {
    // The end comes from a second worker's timer (the page's own timers may be throttled while hidden).
    const done = new Worker(URL.createObjectURL(new Blob(['onmessage=e=>setTimeout(()=>postMessage(0), e.data)'], { type: 'text/javascript' })))
    done.onmessage = () => resolve()
    done.postMessage(ms)
  })
  clearInterval(timer); w.postMessage('stop'); w.terminate()
  return { ...state, ms, rafCallbacks: raf, setInterval15fps: interval, workerTicks15fps: worker, expectedAt15fps: Math.round(ms / 1000 * 15) }
}

/** Clicks a button that asks for video PiP (a real user activation from the automation). */
async function pipAttempt(page) {
  return page.evaluate(() => new Promise(resolve => {
    const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 400
    const c = canvas.getContext('2d'); c.fillStyle = '#69c'; c.fillRect(0, 0, 320, 400)
    const stream = canvas.captureStream(0); const track = stream.getVideoTracks()[0]
    let n = 0
    setInterval(() => { c.fillStyle = n++ % 2 ? '#69c' : '#6c9'; c.fillRect(0, 0, 320, 400); track.requestFrame?.() }, 66)
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = stream
    v.style.cssText = 'position:fixed;left:0;top:0;width:32px;height:40px'
    document.body.append(v)
    void v.play().catch(() => {})
    const button = document.createElement('button'); button.id = 'pip'; button.textContent = 'pip'
    button.style.cssText = 'position:fixed;left:100px;top:100px;width:80px;height:40px'
    document.body.append(button)
    window.__pipResult = new Promise(done => {
      button.onclick = () => {
        const result = { readyState: v.readyState, paused: v.paused }
        if (typeof v.requestPictureInPicture === 'function') {
          v.requestPictureInPicture().then(() => done({ ...result, standard: 'ok', element: Boolean(document.pictureInPictureElement) }), error => {
            let webkit = null
            if (typeof v.webkitSetPresentationMode === 'function') {
              try { v.webkitSetPresentationMode('picture-in-picture'); webkit = v.webkitPresentationMode } catch (e) { webkit = String(e) }
            }
            done({ ...result, standard: `${error.name}: ${error.message}`, webkitPresentationMode: webkit })
          })
        } else if (typeof v.webkitSetPresentationMode === 'function') {
          try { v.webkitSetPresentationMode('picture-in-picture'); done({ ...result, standard: 'absent', webkitPresentationMode: v.webkitPresentationMode }) } catch (e) { done({ ...result, standard: 'absent', webkitPresentationMode: String(e) }) }
        } else done({ ...result, standard: 'absent', webkitPresentationMode: 'absent' })
      }
    })
    const ready = () => (v.readyState >= 2 ? resolve() : setTimeout(ready, 50))
    setTimeout(ready, 100)
    setTimeout(resolve, 3000)
  })).then(async () => {
    await page.click('#pip')
    return page.evaluate(() => Promise.race([window.__pipResult, new Promise(r => setTimeout(() => r({ timeout: true }), 3000))]))
  })
}

/** The same request on an ordinary file video (recorded here with MediaRecorder): is PiP there at all in this build? */
async function pipFileAttempt(page) {
  const prepared = await page.evaluate(async () => {
    if (typeof MediaRecorder !== 'function') return 'no MediaRecorder'
    const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 400
    const c = canvas.getContext('2d'); const stream = canvas.captureStream(30)
    let n = 0; const timer = setInterval(() => { c.fillStyle = n++ % 2 ? '#c96' : '#9c6'; c.fillRect(0, 0, 320, 400) }, 33)
    const type = ['video/mp4', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t))
    const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
    const chunks = []; recorder.ondataavailable = e => chunks.push(e.data)
    const stopped = new Promise(r => { recorder.onstop = r })
    recorder.start(); await new Promise(r => setTimeout(r, 1200)); recorder.stop(); await stopped; clearInterval(timer)
    const v = document.createElement('video'); v.id = 'filevideo'; v.muted = true; v.playsInline = true; v.loop = true
    v.src = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }))
    v.style.cssText = 'position:fixed;left:200px;top:0;width:64px;height:80px'
    document.body.append(v); void v.play().catch(() => {})
    await new Promise(r => { const check = () => (v.readyState >= 2 ? r() : setTimeout(check, 50)); check(); setTimeout(r, 3000) })
    const button = document.createElement('button'); button.id = 'pipfile'; button.textContent = 'pip file'
    button.style.cssText = 'position:fixed;left:100px;top:200px;width:80px;height:40px'
    document.body.append(button)
    window.__pipFile = new Promise(done => {
      button.onclick = () => {
        const support = typeof v.webkitSupportsPresentationMode === 'function' ? v.webkitSupportsPresentationMode('picture-in-picture') : null
        v.requestPictureInPicture().then(() => done({ mime: recorder.mimeType, readyState: v.readyState, webkitSupportsPip: support, standard: 'ok' }), e => done({ mime: recorder.mimeType, readyState: v.readyState, webkitSupportsPip: support, standard: `${e.name}: ${e.message}` }))
      }
    })
    return 'ready'
  })
  if (prepared !== 'ready') return { skipped: prepared }
  await page.click('#pipfile')
  return page.evaluate(() => Promise.race([window.__pipFile, new Promise(r => setTimeout(() => r({ timeout: true }), 3000))]))
}

const server = createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  res.end('<!doctype html><meta charset="utf-8"><title>bench</title><body style="margin:0"></body>')
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const url = `http://127.0.0.1:${server.address().port}/`

async function run(name, launch) {
  const browser = await launch()
  try {
    const context = await browser.newContext()
    const page = await context.newPage()
    page.on('console', message => console.error(`[${name}] ${message.text()}`))
    await page.goto(url)
    const result = await page.evaluate(bench)
    result.browser = `${name} ${browser.version()}`
    console.error(`[${name}] cpu sampling`)
    const sample = async (label, options) => {
      const before = treeCpuSeconds(); const t0 = Date.now()
      const frames = options ? await page.evaluate(o => window.__loop(o), options) : await page.waitForTimeout(options?.ms ?? 6000)
      const seconds = (Date.now() - t0) / 1000
      return { label, frames: frames ?? 0, cpuPct: +((treeCpuSeconds() - before) / seconds * 100).toFixed(1) }
    }
    result.cpu = [await sample('idle page (6 s)')]
    for (const [w, h] of [[320, 400], [480, 600]]) {
      result.cpu.push(await sample(`${w}x${h}@2 GL only 30fps`, { w, h, s: 2, fps: 30, compose: false, ms: 6000 }))
      for (const fps of [15, 24, 30]) result.cpu.push(await sample(`${w}x${h}@2 GL+compose+capture ${fps}fps`, { w, h, s: 2, fps, compose: true, ms: 6000 }))
    }
    console.error(`[${name}] pip attempt`)
    result.pip = await pipAttempt(page).catch(error => ({ error: String(error) }))
    // Another tab in front: does this one become hidden, and which clocks still tick?
    const other = await context.newPage()
    await other.goto(url)
    await other.bringToFront()
    await page.evaluate(() => document.exitPictureInPicture?.().catch(() => {}))
    result.pipFile = await pipFileAttempt(page).catch(error => ({ error: String(error) }))
    console.error(`[${name}] hidden clocks`)
    result.hidden = await page.evaluate(hiddenClocks, 3000)
    return result
  } finally { await browser.close() }
}

const results = []
if (which !== 'chrome') results.push(await run('webkit', () => webkit.launch()))
if (which !== 'webkit') results.push(await run('chrome', () => chromium.launch({ channel: 'chrome' })))
server.close()
const json = JSON.stringify(results, null, 2)
if (outPath) writeFileSync(outPath, json)
console.log(json)
