import assert from 'node:assert/strict'
import test from 'node:test'
import { createScriptLoader, type ScriptLike } from '../src/features/mate-render/script-loader.ts'
import { toV2ExpressionName } from '../src/features/mate-render/expression-map.ts'
import { outfitNameFor } from '../src/features/mate-render/outfit.ts'
import { computePointerGaze, computeCallView, modelPointToScreen, CHAERIN_V2_LANDMARKS } from '../src/features/mate-render/aliving-view.ts'

test('gaze normalization uses each resized viewport bounds, offsets and face projection', () => {
  for (const [width, height, left, top] of [[800, 600, 120, 70], [320, 420, 0, 0], [480, 300, 20, 40]]) {
    const face = modelPointToScreen(CHAERIN_V2_LANDMARKS.centerX, CHAERIN_V2_LANDMARKS.eyesY, width!, height!, computeCallView(width!, height!))
    const base = { faceX: left! + face.x, faceY: top! + face.y, stageWidth: width!, stageHeight: height! }
    assert.deepEqual(computePointerGaze({ ...base, pointerX: base.faceX, pointerY: base.faceY }), { x: 0, y: 0 })
    const gaze = computePointerGaze({ ...base, pointerX: base.faceX + width! * 0.3, pointerY: base.faceY - height! * 0.3 })
    assert.ok(Math.abs(gaze.x - 0.5) < 1e-9 && Math.abs(gaze.y - 0.5) < 1e-9)
    assert.deepEqual(computePointerGaze({ ...base, pointerX: Infinity, pointerY: 0 }), { x: 0, y: 0 })
    assert.deepEqual(computePointerGaze({ ...base, stageWidth: 0, pointerX: 1, pointerY: 1 }), { x: 0, y: 0 })
  }
})

/**
 * DOM-free fakes for the v2 renderer: windows with their own requestAnimationFrame and ResizeObserver, documents,
 * hosts, a canvas and a player. They check the renderer's bookkeeping (which window drives frames, what is released);
 * real WebGL drawing is covered by the dev-server checks, not here.
 */
class FakeWindow extends EventTarget {
  document!: FakeDocument
  readonly name: string
  frames = new Map<number, (now: number) => void>()
  next = 1
  devicePixelRatio = 1
  observers: { observed: unknown[]; disconnected: boolean; fire: () => void }[] = []
  ResizeObserver: unknown
  constructor(name: string) {
    super()
    this.name = name
    const observers = this.observers
    this.ResizeObserver = class {
      observed: unknown[] = []
      disconnected = false
      private readonly callback: () => void
      constructor(callback: () => void) { this.callback = callback; observers.push(this) }
      fire() { this.callback() }
      observe(target: unknown) { this.observed.push(target) }
      disconnect() { this.disconnected = true }
    }
  }
  requestAnimationFrame = (callback: (now: number) => void) => { const id = this.next++; this.frames.set(id, callback); return id }
  cancelAnimationFrame = (id: number) => { this.frames.delete(id) }
  matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
  flush(now = 16) { const list = [...this.frames.values()]; this.frames.clear(); for (const callback of list) callback(now) }
}

class FakeElement {
  parentElement: FakeHost | null = null
  style: Record<string, string> = {}
  dataset: Record<string, string> = {}
  ownerDocument: FakeDocument
  width = 0
  height = 0
  src = ''
  alt = ''
  readonly tag: string
  lost = 0
  constructor(tag: string, doc: FakeDocument) { this.tag = tag; this.ownerDocument = doc }
  setAttribute() {}
  remove() { this.parentElement?.children.splice(this.parentElement.children.indexOf(this), 1); this.parentElement = null }
  getContext() { return { getExtension: () => ({ loseContext: () => { this.lost++ } }) } }
}

class FakeDocument extends EventTarget {
  hidden = false
  defaultView: FakeWindow
  listeners = new Set<() => void>()
  constructor(view: FakeWindow) { super(); this.defaultView = view; view.document = this }
  createElement(tag: string) { return new FakeElement(tag, this) }
  override addEventListener(...args: Parameters<EventTarget['addEventListener']>) { super.addEventListener(...args); if (args[0] === 'visibilitychange') this.listeners.add(args[1] as () => void) }
  override removeEventListener(...args: Parameters<EventTarget['removeEventListener']>) { super.removeEventListener(...args); this.listeners.delete(args[1] as () => void) }
}

class FakeHost {
  children: FakeElement[] = []
  clientWidth = 800
  clientHeight = 600
  ownerDocument: FakeDocument
  constructor(doc: FakeDocument) { this.ownerDocument = doc }
  append(element: FakeElement) { element.remove(); element.parentElement = this; this.children.push(element) }
  getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight } }
}

function fakePlayer(main: FakeWindow) {
  const calls = { frames: 0, frameTimes: [] as number[], looks: [] as { x: number; y: number }[], destroyed: 0, talks: [] as number[], stops: 0, expressions: [] as string[] }
  let throwOnFrame = false
  const player = {
    model: { background: [1, 1, 1, 1] as [number, number, number, number], setView() {}, draw() {} },
    running: true, raf: 0, last: 0,
    frame(now: number) { if (throwOnFrame) throw new Error('GL lost'); calls.frames++; calls.frameTimes.push(now) },
    setExpression(name: string) { calls.expressions.push(name); return true },
    playMotion() { return true },
    talk(ms: number) { calls.talks.push(ms); return true },
    stopMotion() { calls.stops++ },
    lookAt(x: number, y: number) { calls.looks.push({ x, y }) }, setView() {},
    tracked: [] as Record<string, number>[],
    track(params: Record<string, number>) { player.tracked.push(params) },
    destroy() { calls.destroyed++; player.running = false },
  }
  // The real player starts its own loop on the main window when it is created.
  player.raf = main.requestAnimationFrame(() => {})
  return { player, calls, breakFrames: () => { throwOnFrame = true } }
}

async function setup() {
  const main = new FakeWindow('main'), pip = new FakeWindow('pip')
  const mainDoc = new FakeDocument(main), pipDoc = new FakeDocument(pip)
  const g = globalThis as Record<string, unknown>
  const saved = { window: g.window, document: g.document, ResizeObserver: g.ResizeObserver }
  g.window = main
  g.document = mainDoc
  g.ResizeObserver = main.ResizeObserver
  const restore = () => { g.window = saved.window; g.document = saved.document; g.ResizeObserver = saved.ResizeObserver }
  const { AlivingRenderer } = await import('../src/features/mate-render/AlivingRenderer.ts')
  const { AlivingSessionStage } = await import('../src/features/mate-render/AlivingSessionStage.ts')
  return { main, pip, mainDoc, pipDoc, restore, AlivingRenderer, AlivingSessionStage }
}

const source = { kind: 'aliving' as const, modelUrl: '/m/model.json', engineUrl: '/e/engine.js', playerUrl: '/e/player.js' }
const settle = () => new Promise(resolve => setTimeout(resolve, 0))

test('gaze rebinds main → PiP → main, clears pending input, ignores foreign RAF clocks and releases listeners', async (t) => {
  const env = await setup()
  let now = 100_000
  t.mock.method(performance, 'now', () => now)
  const pointer = (win: FakeWindow, x: number, y: number) => {
    win.dispatchEvent(Object.assign(new Event('pointermove'), { pointerType: 'mouse', clientX: x, clientY: y }))
  }
  try {
    const made = fakePlayer(env.main)
    const stage = new env.AlivingSessionStage(source, { loadScript: async () => {}, getPlayer: () => ({ create: async () => made.player as never }) })
    await settle()
    const mainHost = new FakeHost(env.mainDoc), pipHost = new FakeHost(env.pipDoc)
    stage.attach(mainHost as never)
    stage.setTracking(true)
    pointer(env.main, 800, 0)
    now += 16
    env.main.flush(100_016)
    assert.ok(made.calls.looks.at(-1)!.x > 0)
    pointer(env.main, 0, 600) // must not be interpreted in PiP
    stage.attach(pipHost as never)
    assert.deepEqual(made.calls.looks.at(-1), { x: 0, y: 0 })
    const count = made.calls.looks.length
    pointer(env.main, 800, 0)
    env.main.flush()
    assert.equal(made.calls.looks.length, count, 'old window has no pointer listener or pending gaze frame')
    pointer(env.pip, 800, 0)
    now += 16
    env.pip.flush(16) // new document's time origin
    const first = made.calls.looks.at(-1)!
    assert.ok(first.x > 0 && first.x < 0.75 && Number.isFinite(first.y))
    now += 16
    env.pip.flush(32)
    assert.ok(made.calls.looks.at(-1)!.x > first.x, 'tracking continues despite PiP clock being much smaller')
    assert.equal(made.calls.frameTimes.at(-1), now, 'player frames use the original realm clock too')
    env.pip.dispatchEvent(new Event('blur'))
    const beforeBlur = made.calls.looks.at(-1)!.x
    now += 100
    env.pip.flush(132)
    assert.ok(made.calls.looks.at(-1)!.x < beforeBlur, 'blur eases to front')
    stage.detach(pipHost as never)
    assert.deepEqual(made.calls.looks.at(-1), { x: 0, y: 0 })
    pointer(env.main, 0, 600)
    now += 16
    env.main.flush(200_000)
    assert.ok(made.calls.looks.at(-1)!.x < 0, 'main tracking resumes')
    stage.destroy()
    const finalCount = made.calls.looks.length
    pointer(env.main, 800, 0)
    pointer(env.pip, 800, 0)
    env.main.flush(); env.pip.flush()
    assert.equal(made.calls.looks.length, finalCount, 'destroy releases both sources')
    assert.equal(env.main.frames.size + env.pip.frames.size, 0)
  } finally { env.restore() }
})

test('the canvas moves to a PiP window and back on one player: frames and resize observation follow the host window', async () => {
  const env = await setup()
  try {
    const made = fakePlayer(env.main)
    let creates = 0
    const renderer = new env.AlivingRenderer({
      ...source, loadScript: async () => {}, getPlayer: () => ({ create: async () => { creates++; return made.player as never } }),
    })
    const mainHost = new FakeHost(env.mainDoc), pipHost = new FakeHost(env.pipDoc)
    renderer.attach(mainHost as never)
    await settle()
    assert.equal(renderer.getStatus(), 'ready')
    env.main.flush()
    assert.equal(made.calls.frames, 1, 'frames run on the main window')

    renderer.attach(pipHost as never)
    assert.equal(env.main.frames.size, 0, 'the main window loop is cancelled')
    env.pip.flush()
    env.pip.flush()
    assert.equal(made.calls.frames, 3, 'frames run on the PiP window')
    assert.equal(env.pip.observers.length, 1, 'the PiP host is observed by a PiP-window ResizeObserver')
    assert.equal(env.main.observers.at(-1)?.disconnected, true)
    // Hiding the original tab does not stop the PiP loop.
    env.mainDoc.hidden = true
    for (const listener of env.mainDoc.listeners) listener()
    env.pip.flush()
    assert.equal(made.calls.frames, 4)
    // A PiP resize reaches the renderer through the PiP window's observer.
    pipHost.clientWidth = 320
    env.pip.observers[0]!.fire()

    env.mainDoc.hidden = false
    renderer.attach(mainHost as never)
    assert.equal(env.pip.frames.size, 0, 'the PiP loop is cancelled on return')
    env.main.flush()
    assert.equal(made.calls.frames, 5)
    assert.equal(creates, 1, 'moving never recreates the player')

    // Destroy while drawing in PiP: the loop on that window is cancelled before the player is dropped.
    renderer.attach(pipHost as never)
    renderer.destroy()
    assert.equal(env.pip.frames.size, 0)
    assert.equal(made.calls.destroyed, 1)
    renderer.destroy()
    assert.equal(made.calls.destroyed, 1, 'destroy is idempotent')
  } finally { env.restore() }
})

test('track forwards a pose to the player only while ready, and never after destroy', async () => {
  const env = await setup()
  try {
    const made = fakePlayer(env.main)
    let resolveCreate: (player: never) => void = () => {}
    const renderer = new env.AlivingRenderer({
      ...source, loadScript: async () => {}, getPlayer: () => ({ create: () => new Promise(resolve => { resolveCreate = resolve }) }),
    })
    renderer.attach(new FakeHost(env.mainDoc) as never)
    await settle()
    assert.equal(renderer.canTrack(), false)
    assert.equal(renderer.track({ ParamEyeLOpen: 0 }), false, 'nothing to drive while loading')
    resolveCreate(made.player as never)
    await settle()
    assert.equal(renderer.canTrack(), true)
    assert.equal(renderer.track({ ParamEyeLOpen: 0, ParamAngleY: -20 }), true)
    assert.deepEqual(made.player.tracked, [{ ParamEyeLOpen: 0, ParamAngleY: -20 }])
    renderer.destroy()
    assert.equal(renderer.track({ ParamEyeLOpen: 1 }), false)
    assert.equal(made.player.tracked.length, 1)
  } finally {
    env.restore()
  }
})

test('readParams: the player\'s current values without the expression\'s added pose, only while ready', async () => {
  const env = await setup()
  try {
    const made = fakePlayer(env.main)
    const player = made.player as typeof made.player & { model: { params?: Record<string, unknown> }; poseNow?: Record<string, number> }
    player.model.params = { angleX: 0.3, angleY: -0.1, junk: 'x' }
    player.poseNow = { angleY: -0.35 }
    let resolveCreate: (player: never) => void = () => {}
    const renderer = new env.AlivingRenderer({
      ...source, loadScript: async () => {}, getPlayer: () => ({ create: () => new Promise(resolve => { resolveCreate = resolve }) }),
    })
    renderer.attach(new FakeHost(env.mainDoc) as never)
    await settle()
    assert.equal(renderer.readParams(['angleX']), null, 'nothing while loading')
    resolveCreate(player as never)
    await settle()
    const read = renderer.readParams(['angleX', 'angleY', 'bodyX', 'junk'])
    assert.ok(read)
    assert.equal(read.angleX, 0.3)
    assert.ok(Math.abs((read.angleY ?? NaN) - 0.25) < 1e-9, 'the added pose is taken off')
    assert.deepEqual(Object.keys(read).sort(), ['angleX', 'angleY'], 'missing and non-numeric ids are left out')
    delete player.model.params
    assert.equal(renderer.readParams(['angleX']), null, 'a player without parameters')
    renderer.destroy()
    assert.equal(renderer.readParams(['angleX']), null)
  } finally {
    env.restore()
  }
})

test('outfitNameFor: the outfit whose label is the server code, else default (null, unknown label, no list, junk)', () => {
  const outfits = [{ name: 'default', label: '기본' }, { name: 'oc4ad1', label: 'NAVY_CARDIGAN' }]
  assert.equal(outfitNameFor(outfits, 'NAVY_CARDIGAN'), 'oc4ad1')
  assert.equal(outfitNameFor(outfits, null), 'default')
  assert.equal(outfitNameFor(outfits, undefined), 'default')
  assert.equal(outfitNameFor(outfits, 'SCHOOL_UNIFORM'), 'default', 'a code the model does not have')
  assert.equal(outfitNameFor([], 'NAVY_CARDIGAN'), 'default', 'today\'s 채린 model: no outfits')
  assert.equal(outfitNameFor(undefined, 'NAVY_CARDIGAN'), 'default')
  assert.equal(outfitNameFor([null, 'x', { label: 'NAVY_CARDIGAN' }, { label: 'NAVY_CARDIGAN', name: '' }], 'NAVY_CARDIGAN'), 'default')
})

/** A fake player with outfits (`model.json` `outfits`, as player.js lists them) recording what it was asked to wear. */
function withOutfits(player: Record<string, unknown>, outfits: unknown, worn: string[]) {
  return Object.assign(player, { outfits, setOutfit(name: string) { worn.push(name); return true } })
}

test('the outfit is worn once the model is ready, follows later codes, and stays on one player through PiP', async () => {
  const env = await setup()
  try {
    const made = fakePlayer(env.main)
    const worn: string[] = []
    withOutfits(made.player, [{ name: 'default', label: '기본' }, { name: 'oc4ad1', label: 'NAVY_CARDIGAN' }], worn)
    let resolveCreate: (player: never) => void = () => {}
    let creates = 0
    const stage = new env.AlivingSessionStage(source, {
      loadScript: async () => {}, getPlayer: () => ({ create: () => { creates++; return new Promise(resolve => { resolveCreate = resolve }) } }),
    })
    await settle()
    // Asked while the model loads (the connection prepares it before the screen): kept, worn when ready.
    stage.setOutfit('NAVY_CARDIGAN')
    assert.deepEqual(worn, [])
    resolveCreate(made.player as never)
    await settle()
    assert.equal(stage.getStatus(), 'ready')
    assert.deepEqual(worn, ['oc4ad1'])
    // A resume with another episode: a code the model lacks, then none.
    stage.setOutfit('SCHOOL_UNIFORM')
    stage.setOutfit(null)
    assert.deepEqual(worn, ['oc4ad1', 'default', 'default'])
    // PiP and back: the same player, nothing reloads or re-dresses.
    const mainHost = new FakeHost(env.mainDoc), pipHost = new FakeHost(env.pipDoc)
    stage.attach(mainHost as never)
    stage.attach(pipHost as never)
    stage.detach(pipHost as never)
    assert.equal(creates, 1)
    assert.equal(worn.length, 3)
    stage.destroy()
    stage.setOutfit('NAVY_CARDIGAN')
    assert.equal(worn.length, 3, 'nothing after destroy')
  } finally {
    env.restore()
  }
})

test('a player without outfits, or one whose outfit call throws, is left alone (the model still works)', async () => {
  const env = await setup()
  try {
    // No `setOutfit` (players before 11-29): nothing is called, the renderer stays ready.
    const plain = fakePlayer(env.main)
    const renderer = new env.AlivingRenderer({ ...source, loadScript: async () => {}, getPlayer: () => ({ create: async () => plain.player as never }) })
    renderer.setOutfit('NAVY_CARDIGAN')
    renderer.attach(new FakeHost(env.mainDoc) as never)
    await settle()
    assert.equal(renderer.getStatus(), 'ready')
    renderer.setOutfit(null)
    renderer.destroy()

    // `outfits` that throws and a `setOutfit` that throws: swallowed.
    const broken = fakePlayer(env.main)
    let calls = 0
    Object.defineProperty(broken.player, 'outfits', { configurable: true, get() { throw new Error('no model json') } })
    Object.assign(broken.player, { setOutfit() { calls++; throw new Error('bad param') } })
    const second = new env.AlivingRenderer({ ...source, loadScript: async () => {}, getPlayer: () => ({ create: async () => broken.player as never }) })
    second.attach(new FakeHost(env.mainDoc) as never)
    await settle()
    assert.doesNotThrow(() => second.setOutfit('NAVY_CARDIGAN'))
    assert.equal(second.getStatus(), 'ready')
    Object.defineProperty(broken.player, 'outfits', { value: [] })
    assert.doesNotThrow(() => second.setOutfit(null))
    assert.equal(calls, 1, 'the throwing getter stopped the first call before setOutfit')
    assert.equal(second.getStatus(), 'ready')
    second.destroy()

    // Never asked (an older server: no `outfit` in 16 · 17): the model keeps what it wears.
    const untouched = fakePlayer(env.main)
    const worn: string[] = []
    withOutfits(untouched.player, [{ name: 'oc4ad1', label: 'NAVY_CARDIGAN' }], worn)
    const third = new env.AlivingRenderer({ ...source, loadScript: async () => {}, getPlayer: () => ({ create: async () => untouched.player as never }) })
    third.attach(new FakeHost(env.mainDoc) as never)
    await settle()
    assert.deepEqual(worn, [])
    third.destroy()
  } finally {
    env.restore()
  }
})

test('a player created after the renderer was destroyed is released and never becomes ready', async () => {
  const env = await setup()
  try {
    const made = fakePlayer(env.main)
    let finish: () => void = () => {}
    const renderer = new env.AlivingRenderer({
      ...source, loadScript: async () => {},
      getPlayer: () => ({ create: () => new Promise(resolve => { finish = () => resolve(made.player as never) }) }),
    })
    renderer.attach(new FakeHost(env.mainDoc) as never)
    await settle()
    renderer.destroy()
    finish()
    await settle()
    assert.equal(made.calls.destroyed, 1)
    assert.equal(renderer.getStatus(), 'loading')
  } finally { env.restore() }
})

test('destroying while scripts load ends this renderer\'s wait through its abort signal', async () => {
  const env = await setup()
  try {
    let signal: AbortSignal | undefined
    let creates = 0
    const renderer = new env.AlivingRenderer({
      ...source,
      loadScript: (_url, s) => { signal = s; return new Promise((_resolve, reject) => s?.addEventListener('abort', () => reject(new Error('aborted')))) },
      getPlayer: () => ({ create: async () => { creates++; return fakePlayer(env.main).player as never } }),
    })
    renderer.preload()
    renderer.destroy()
    await settle()
    assert.equal(signal?.aborted, true)
    assert.equal(creates, 0)
  } finally { env.restore() }
})

test('a frame that throws stops the loop and reports error (the screen shows the still image)', async () => {
  const env = await setup()
  try {
    const made = fakePlayer(env.main)
    const renderer = new env.AlivingRenderer({ ...source, loadScript: async () => {}, getPlayer: () => ({ create: async () => made.player as never }) })
    renderer.attach(new FakeHost(env.mainDoc) as never)
    await settle()
    made.breakFrames()
    const original = console.warn
    console.warn = () => {}
    try { env.main.flush() } finally { console.warn = original }
    assert.equal(renderer.getStatus(), 'error')
    assert.equal(env.main.frames.size, 0, 'no further frame is scheduled')
    renderer.destroy()
  } finally { env.restore() }
})

test('talking follows on/off: a chunk plays once ready, turning it off stops the motion', async () => {
  const env = await setup()
  try {
    const made = fakePlayer(env.main)
    const renderer = new env.AlivingRenderer({ ...source, loadScript: async () => {}, getPlayer: () => ({ create: async () => made.player as never }) })
    renderer.setTalking(true)
    renderer.attach(new FakeHost(env.mainDoc) as never)
    await settle()
    assert.equal(made.calls.talks.length, 1, 'talking requested before ready starts when the model is ready')
    renderer.setTalking(false)
    assert.equal(made.calls.stops, 1)
    assert.equal(renderer.isTalking(), false)
    renderer.destroy()
  } finally { env.restore() }
})

test('the call stage moves the mouth by the talk motion only: frames never track, so she keeps glancing around', async () => {
  const env = await setup()
  try {
    const made = fakePlayer(env.main)
    const stage = new env.AlivingSessionStage(source, { loadScript: async () => {}, getPlayer: () => ({ create: async () => made.player as never }) })
    stage.attach(new FakeHost(env.mainDoc) as never)
    await settle()
    assert.equal('setMouthSource' in stage, false, 'a v2 stage has no voice-level mouth (Cubism stages only)')
    stage.setTalking(true)
    for (let i = 0; i < 5; i++) env.main.flush()
    assert.ok(made.calls.frames >= 5)
    assert.equal(made.calls.talks.length, 1, 'the talk motion plays')
    assert.deepEqual(made.player.tracked, [], 'no pose is sent: the player\'s own look-around stays on')
    stage.setTalking(false)
    assert.equal(made.calls.stops, 1)
    stage.destroy()
  } finally { env.restore() }
})

test('around talking the renderer owns her mouth: no open smile while or after she talks, the next face hands it back', async () => {
  const env = await setup()
  try {
    const made = fakePlayer(env.main)
    const happy = { eyeSmile: 1, mouthForm: 1, mouthOpen: 0.4 }
    const params: Record<string, number> = { mouthOpen: 0.4, mouthForm: 1, mouthWide: 0, eyeSmile: 1 }
    // Like the real player: the face's ids are written every frame (after anything set before the frame).
    const inner = made.player as unknown as { expr: Record<string, number>; frame(now: number): void }
    Object.assign(made.player.model, {
      params,
      set(id: string, value: number) { params[id] = value },
      json: { params: [{ id: 'mouthOpen', default: 0 }, { id: 'mouthForm', default: 0 }, { id: 'mouthWide', default: 0 }] },
    })
    inner.expr = happy
    const frame = made.player.frame
    inner.frame = (now: number) => { frame(now); for (const [id, value] of Object.entries(inner.expr)) params[id] = value }
    const renderer = new env.AlivingRenderer({ ...source, loadScript: async () => {}, getPlayer: () => ({ create: async () => made.player as never }) })
    renderer.attach(new FakeHost(env.mainDoc) as never)
    await settle()
    const run = async (frames: number) => { for (let i = 0; i < frames; i++) { env.main.flush(); await new Promise(resolve => setTimeout(resolve, 20)) } }

    await run(3)
    assert.deepEqual([params.mouthOpen, params.mouthForm], [0.4, 1], 'not talking yet: the face is the player\'s own')

    renderer.setTalking(true)
    await run(25)
    assert.equal('mouthOpen' in inner.expr || 'mouthForm' in inner.expr, false, 'the face\'s mouth is taken out while she talks')
    assert.equal(happy.mouthOpen, 0.4, 'the model\'s expression table is not changed')
    assert.ok(Math.abs(params.mouthForm) < 0.01, 'flat while talking: 「O」·「o」')

    params.mouthOpen = 0.6 // the talk motion's last 「O」
    renderer.setTalking(false)
    await run(50)
    assert.ok(params.mouthOpen < 0.01, 'closed after talking')
    assert.ok(params.mouthForm > 0.99, 'with the face\'s own (closed) smile')

    inner.expr = { mouthOpen: 1 } // a new face after talking (a yawn): hers again
    await run(3)
    assert.equal(params.mouthOpen, 1)
    renderer.destroy()
  } finally { env.restore() }
})

test('closeOpenSmile (call screen, PiP): an open smile shows shut with or without talking; off, the face is left as drawn', async () => {
  const env = await setup()
  try {
    const build = async (closeOpenSmile: boolean) => {
      const made = fakePlayer(env.main)
      const params: Record<string, number> = { mouthOpen: 0, mouthForm: 0, mouthWide: 0 }
      const inner = made.player as unknown as { expr: Record<string, number>; frame(now: number): void }
      Object.assign(made.player.model, { params, set(id: string, value: number) { params[id] = value }, json: { params: [] } })
      inner.expr = {}
      const frame = made.player.frame
      inner.frame = (now: number) => { frame(now); for (const [id, value] of Object.entries(inner.expr)) params[id] = value }
      const renderer = new env.AlivingRenderer({ ...source, closeOpenSmile, loadScript: async () => {}, getPlayer: () => ({ create: async () => made.player as never }) })
      renderer.attach(new FakeHost(env.mainDoc) as never)
      await settle()
      return { renderer, inner, params }
    }
    const run = async (frames: number) => { for (let i = 0; i < frames; i++) { env.main.flush(); await new Promise(resolve => setTimeout(resolve, 20)) } }

    const call = await build(true)
    call.inner.expr = { mouthOpen: 0.4, mouthForm: 1 } // happy arrives (a reply before its voice, a tap)
    await run(3)
    assert.deepEqual([call.params.mouthOpen, call.params.mouthForm], [0, 1], 'a closed smile, never the half-open one')
    call.inner.expr = { mouthOpen: 1, mouthForm: -0.6 } // a yawn opens her mouth as drawn
    await run(2)
    assert.equal(call.params.mouthOpen, 1)
    call.renderer.destroy()

    const login = await build(false)
    login.inner.expr = { mouthOpen: 0.4, mouthForm: 1 }
    await run(3)
    assert.deepEqual([login.params.mouthOpen, login.params.mouthForm], [0.4, 1], 'other stages keep the face as drawn')
    login.renderer.destroy()
  } finally { env.restore() }
})

test('the session stage keeps one model across PiP moves and swaps in the still image if drawing breaks later', async () => {
  const env = await setup()
  try {
    const made = fakePlayer(env.main)
    let creates = 0
    const stage = new env.AlivingSessionStage(source, {
      stillImage: '/still.webp', loadScript: async () => {},
      getPlayer: () => ({ create: async () => { creates++; return made.player as never } }),
    })
    await settle()
    assert.equal(stage.getStatus(), 'ready', 'preloads before any host')
    const mainHost = new FakeHost(env.mainDoc), pipHost = new FakeHost(env.pipDoc)
    stage.attach(mainHost as never)
    stage.attach(pipHost as never)
    assert.equal(pipHost.children.length, 1)
    assert.equal(mainHost.children.length, 0)
    assert.equal(env.pip.observers.length >= 1, true, 'the stage observes the PiP host from the PiP window')
    stage.detach(pipHost as never)
    assert.equal(mainHost.children.length, 1)
    assert.equal(creates, 1)

    let notified = 0
    stage.subscribe(() => notified++)
    made.breakFrames()
    const original = console.warn
    console.warn = () => {}
    try { env.main.flush() } finally { console.warn = original }
    assert.equal(stage.getStatus(), 'ready', 'a live model that broke keeps the stage visible')
    assert.equal(stage.isDegraded(), true)
    assert.equal(notified, 0)
    assert.deepEqual(mainHost.children.map(child => [child.tag, child.src]), [['img', '/still.webp']])
    // The still follows the stage into PiP and back.
    stage.attach(pipHost as never)
    assert.deepEqual(pipHost.children.map(child => child.tag), ['img'])
    assert.equal(mainHost.children.length, 0)
    stage.destroy()
    assert.equal(pipHost.children.length, 0)
    assert.equal(made.calls.destroyed, 1)
  } finally { env.restore() }
})

test('the script loader times out a stalled request, forgets it, and a retry starts a fresh script', async () => {
  const scripts: (ScriptLike & { removed: boolean })[] = []
  const timers: (() => void)[] = []
  const loader = createScriptLoader({
    host: () => ({
      createScript: () => {
        const script = { src: '', async: true, onload: null, onerror: null, removed: false, remove() { this.removed = true } } as ScriptLike & { removed: boolean }
        scripts.push(script)
        return script
      },
      append() {},
    }),
    setTimer: callback => { timers.push(callback); return timers.length },
    clearTimer: () => {},
  })
  const first = loader.load('/engine.js')
  const again = loader.load('/engine.js')
  assert.equal(scripts.length, 1, 'concurrent callers share one request')
  timers[0]!()
  await assert.rejects(first, /제한 시간/)
  await assert.rejects(again, /제한 시간/)
  assert.equal(scripts[0]!.removed, true)
  assert.equal(loader.pending('/engine.js'), false)

  const retry = loader.load('/engine.js')
  assert.equal(scripts.length, 2, 'the retry does not reuse the stalled promise')
  scripts[1]!.onload?.()
  await retry
  // A late timer for a finished load does nothing; the success stays shared.
  timers[1]!()
  await loader.load('/engine.js')
  assert.equal(scripts.length, 2)
  assert.equal(scripts[1]!.removed, false)

  // An error is forgotten too.
  const failed = loader.load('/player.js')
  scripts[2]!.onerror?.()
  await assert.rejects(failed, /불러오지 못했어요/)
  assert.equal(loader.pending('/player.js'), false)

  // A caller's abort ends only that caller's wait.
  const controller = new AbortController()
  const mine = loader.load('/reactions.js', controller.signal)
  const other = loader.load('/reactions.js')
  controller.abort()
  await assert.rejects(mine, /취소/)
  scripts[3]!.onload?.()
  await other
  await assert.rejects(loader.load('/x.js', controller.signal), /취소/)
})

test('toV2ExpressionName ignores non-string and prototype-named values instead of throwing', () => {
  for (const value of [42, {}, [], true, Symbol('x')]) assert.equal(toV2ExpressionName(value), undefined)
  for (const value of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'files/constructor']) {
    assert.equal(toV2ExpressionName(value), undefined, value)
  }
  assert.equal(toV2ExpressionName(undefined), null)
  assert.equal(toV2ExpressionName(null), null)
  assert.equal(toV2ExpressionName(' 삐짐 '), 'sulky')
  assert.equal(toV2ExpressionName('files/004.exp3.json'), 'sulky')
})
