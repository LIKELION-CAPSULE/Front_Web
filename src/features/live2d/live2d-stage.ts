import type { Application } from 'pixi.js'
import type { Live2DModel } from 'untitled-pixi-live2d-engine/cubism'
import { renderPixelRatio } from '../../shared/lib/app-zoom.ts'
import { createBlinkState, stepBlink, type BlinkState } from './blink.ts'
import { computeStagePlacement } from './call-framing.ts'
import type { AvatarFaceParams } from './face-follow.ts'
import {
  BREATH_DEPTH, CUBISM_CORE_PATH, FALLBACK_EYE_BLINK_IDS, FOCUS_ORIGIN_Y, FOCUS_STRENGTH,
} from './live2d-constants.ts'

export type Live2DLayout = { scale: number; offsetX: number; offsetY: number }
/**
 * Where a model's figure sits on its own canvas (model canvas units, y down), measured from its drawables once it has
 * loaded. `head` is the hit area named 「Head」 when the model declares one.
 */
export type Live2DFigureBounds = {
  canvasWidth: number
  canvasHeight: number
  /** The topmost and bottommost drawn point (crown and feet; may overflow the canvas). */
  top: number
  bottom: number
  head: { top: number; height: number; centerX: number } | null
}
/** A placement on the tile: the model's scale and where (tile px) its canvas center goes. */
export type Live2DFramePlacement = { scale: number; centerX: number; centerY: number }

/** The parts of the engine's internal model read to measure a figure. */
export type FigureSource = {
  originalWidth: number
  originalHeight: number
  getDrawableIDs(): string[]
  getDrawableBounds(index: number): { x: number; y: number; width: number; height: number }
  hitAreas?: Record<string, { name?: string; index: number }>
}

/** Measures a model's figure (drawables' union, 「Head」 hit area); null when nothing usable is drawn. */
export function measureFigure(model: FigureSource): Live2DFigureBounds | null {
  try {
    const count = model.getDrawableIDs().length
    let top = Infinity
    let bottom = -Infinity
    for (let index = 0; index < count; index++) {
      const box = model.getDrawableBounds(index)
      if (!(box.height > 0) || !Number.isFinite(box.y)) continue
      top = Math.min(top, box.y)
      bottom = Math.max(bottom, box.y + box.height)
    }
    if (!(bottom > top) || !(model.originalWidth > 0) || !(model.originalHeight > 0)) return null
    const area = Object.values(model.hitAreas ?? {}).find(value => value.name?.trim().toLowerCase() === 'head')
    const box = area ? model.getDrawableBounds(area.index) : null
    const head = box && box.height > 0 && Number.isFinite(box.y) && Number.isFinite(box.x)
      ? { top: box.y, height: box.height, centerX: box.x + box.width / 2 }
      : null
    return { canvasWidth: model.originalWidth, canvasHeight: model.originalHeight, top, bottom, head }
  } catch {
    return null
  }
}
export type Live2DStatus = 'loading' | 'ready' | 'error'
export type Live2DLookOptions = {
  /** Multiplier for head movement relative to gaze target (default 1). */
  headScale?: number
  /** Multiplier for eye-ball movement relative to gaze target (default 1). */
  eyeScale?: number
  /** Optional head tilt angle (ParamAngleZ) in degrees (default 0). */
  tiltDeg?: number
}

type Engine = typeof import('untitled-pixi-live2d-engine/cubism')
type Pixi = typeof import('pixi.js')
type ModelSettings = {
  FileReferences?: { Expressions?: { Name?: string; File?: string }[] } & Record<string, unknown>
  Groups?: { Name?: string; Ids?: string[] }[]
} & Record<string, unknown>
/** The parts of the library's expression manager used to add server-provided expressions at runtime. */
type ExpressionManager = {
  definitions: { Name?: string; File: string }[]
  reserveExpressionIndex: number
  currentExpression: unknown
  defaultExpression: unknown
  setExpression(index: number): Promise<boolean>
  resetExpression(): void
}
type CoreModel = {
  getParameterCount(): number
  getParameterId(index: number): { getString(): { s: string } }
  getParameterValueByIndex(index: number): number
  setParameterValueByIndex(index: number, value: number): void
}

/** Device-pixel cap of the stage canvas (the zoom multiplies on top, see renderPixelRatio). */
const MAX_RESOLUTION = 2

let corePromise: Promise<void> | null = null
function loadCore(baseUrl: string) {
  if ('Live2DCubismCore' in window) return Promise.resolve()
  corePromise ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = new URL(CUBISM_CORE_PATH, baseUrl).href
    script.onload = () => resolve()
    script.onerror = () => {
      corePromise = null
      script.remove()
      reject(new Error('Cubism Core를 불러오지 못했어요.'))
    }
    document.head.append(script)
  })
  return corePromise
}

let enginePromise: Promise<{ pixi: Pixi; engine: Engine }> | null = null
/** The engine checks for the Core global when its module runs, so it is imported only after the Core script loads. */
function loadEngine(baseUrl: string) {
  enginePromise ??= loadCore(baseUrl)
    .then(() => Promise.all([import('pixi.js'), import('untitled-pixi-live2d-engine/cubism')]))
    .then(([pixi, engine]) => {
      pixi.extensions.add(engine.Live2DPlugin)
      // The default start-up logs every Cubism message; keep only errors.
      engine.startUpCubism({ logFunction: (message: string) => console.error(message), loggingLevel: 4 } as unknown as Parameters<Engine['startUpCubism']>[0])
      assets = pixi.Assets
      return { pixi, engine }
    })
  enginePromise.catch(() => { enginePromise = null })
  return enginePromise
}

/**
 * Texture lifetime. The engine loads a model's textures through Pixi's global `Assets` (cached by URL), and destroying
 * the model leaves them there: decoded images of every model ever shown stay in memory (picking through the six
 * avatars kept about 160 MB). Stages count their model's users; when the last stage of a model is gone, its textures
 * are unloaded (destroyed and dropped from the cache). Two stages of one model (a switch overlapping, StrictMode,
 * picking the same avatar again) share the cached textures until both are gone, and a new stage waits for an unload
 * of its model that is still running, so it never receives a texture being destroyed.
 */
const modelUsers = new Map<string, number>()
const modelTextures = new Map<string, string[]>()
const unloading = new Map<string, Promise<void>>()
let assets: Pixi['Assets'] | null = null

function holdModel(modelJsonUrl: string) {
  modelUsers.set(modelJsonUrl, (modelUsers.get(modelJsonUrl) ?? 0) + 1)
}
function dropModel(modelJsonUrl: string) {
  const users = (modelUsers.get(modelJsonUrl) ?? 1) - 1
  if (users > 0) modelUsers.set(modelJsonUrl, users)
  else {
    modelUsers.delete(modelJsonUrl)
    unloadTextures(modelJsonUrl)
  }
}
function unloadTextures(modelJsonUrl: string) {
  const urls = modelTextures.get(modelJsonUrl)
  if (modelUsers.has(modelJsonUrl) || !urls || !assets) return
  modelTextures.delete(modelJsonUrl)
  const done = assets.unload(urls).catch((error: unknown) => console.warn('Live2D 텍스처를 정리하지 못했어요.', error))
    .finally(() => { if (unloading.get(modelJsonUrl) === done) unloading.delete(modelJsonUrl) })
  unloading.set(modelJsonUrl, done)
}

/** Destroys a Pixi app and releases its WebGL context at once, so switching models never piles up contexts. */
function destroyApp(app: Application) {
  const gl = (app.renderer as { gl?: WebGLRenderingContext } | undefined)?.gl
  app.destroy({ removeView: true }, { children: true, texture: true, textureSource: true })
  // Release the context explicitly so GPU memory frees as soon as the page is left.
  if (gl && !gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext()
}

const clamp = (value: number) => Math.max(-1, Math.min(1, value))
/**
 * A held start (`holdStart`, the avatar picker's poster frame): the model's first idle motion (not a random one) is
 * started and the model is stepped this many frames of this length, with no blink and the face forward, before it is
 * first drawn. The idle motion has faded in (the library's default is 2 s) and pose, physics and breathing have settled,
 * into the same picture every time (scripts/capture-avatar-posters.mjs renders exactly this frame). `play()` carries on
 * with that same motion, so the model never changes pose right after it appears.
 */
export const START_POSE_FRAMES = 150
export const START_POSE_FRAME_MS = 1000 / 60
/** The library's idle priority (MotionPriority.IDLE). */
const IDLE_PRIORITY = 1
export type Live2DStageOptions = {
  /** Limits for a small second model beside the mate (the call screen's 「나」 tile avatar). */
  maxFps?: number
  maxResolution?: number
  /**
   * Draw a fixed start frame (first idle motion stepped a fixed time; no blink, no ticker) until `play()`: the avatar picker cross-fades a
   * pre-rendered poster of exactly this frame into the model, then lets it move.
   */
  holdStart?: boolean
  /**
   * Places the model from its measured figure instead of the layout's scale and offsets (the 「나」 tile frames the
   * head and shoulders). The layout is used only when the figure cannot be measured.
   */
  frame?: (tileWidth: number, tileHeight: number, figure: Live2DFigureBounds) => Live2DFramePlacement
}
/**
 * While a tile keeps changing size (the chat panel sliding open), the drawing buffer is reallocated once this long
 * after the last change instead of on every frame. Reallocating a full-screen buffer each frame stutters.
 */
export const RESIZE_SETTLE_MS = 140

/**
 * One WebGL canvas and one model for the study page.
 * The canvas moves between tiles (grid, focus, small, rest) instead of creating a new context per tile.
 */
export class Live2DStage {
  private status: Live2DStatus = 'loading'
  private readonly listeners = new Set<() => void>()
  private app: Application | null = null
  private model: Live2DModel | null = null
  private hosts: HTMLElement[] = []
  private observer: ResizeObserver | null = null
  /** The host the drawing buffer was last sized for; a new host is sized at once. */
  private sizedHost: HTMLElement | null = null
  private settleTimer: ReturnType<typeof setTimeout> | undefined
  private frameWindow: Window | null = null
  private externalFrame: number | null = null
  private destroyed = false
  private tracking = false
  private paused = false
  private lookOverride: { x: number; y: number; headScale: number; eyeScale: number; tiltDeg: number } | null = null
  private lookAnim = { extraEyeX: 0, extraEyeY: 0, tiltDeg: 0 }
  private expression: string | null = null
  private mouthSource: (() => number | null) | null = null
  private faceSource: (() => AvatarFaceParams | null) | null = null
  /** The face values of the frame being updated (read once per model update, applied in two places). */
  private face: AvatarFaceParams | null = null
  private blink: BlinkState = createBlinkState(performance.now())
  private readonly modelJsonUrl: string
  private readonly layout: Live2DLayout
  private readonly maxResolution: number
  private readonly maxFps: number
  /** Showing the start frame until `play()` (`holdStart`). */
  private held: boolean
  private readonly frame: Live2DStageOptions['frame']
  /** Measured on the first placement with a frame (undefined: not yet; null: unmeasurable, use the layout). */
  private figure: Live2DFigureBounds | null | undefined

  constructor(modelJsonUrl: string, layout: Live2DLayout, baseUrl: string, options: Live2DStageOptions = {}) {
    this.modelJsonUrl = modelJsonUrl
    this.layout = layout
    this.maxResolution = options.maxResolution ?? MAX_RESOLUTION
    this.maxFps = options.maxFps ?? 0
    this.held = Boolean(options.holdStart)
    this.frame = options.frame
    holdModel(modelJsonUrl)
    this.load(baseUrl).catch((error: unknown) => {
      if (this.destroyed) return
      console.warn('Live2D 모델을 불러오지 못했어요.', error)
      this.teardown()
      this.setStatus('error')
    })
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  getStatus = () => this.status

  private setStatus(status: Live2DStatus) {
    if (this.status === status) return
    this.status = status
    for (const listener of this.listeners) listener()
  }

  private async load(baseUrl: string) {
    const { pixi, engine } = await loadEngine(baseUrl)
    if (this.destroyed) return
    const response = await fetch(this.modelJsonUrl, { credentials: 'omit' })
    if (!response.ok) throw new Error(`model3.json ${response.status}`)
    const settings = await response.json() as ModelSettings
    if (this.destroyed) return
    // An expression manager exists only when Expressions is declared; server files may be added later.
    const references = settings.FileReferences ?? {}
    settings.FileReferences = { ...references, Expressions: references.Expressions ?? [] }
    const app = new pixi.Application()
    await app.init({
      preference: 'webgl', backgroundAlpha: 0, antialias: true, autoDensity: true,
      // Device pixels × the wide-window zoom (app-zoom.ts), so an enlarged tile stays sharp; re-read on every resize.
      resolution: renderPixelRatio(this.maxResolution), width: 1, height: 1,
    })
    if (this.destroyed) { destroyApp(app); return }
    if (this.maxFps > 0) app.ticker.maxFPS = this.maxFps
    this.app = app
    // Held: nothing may step the model before its start frame is set (the app's ticker starts on init).
    if (this.held) app.ticker.stop()
    app.canvas.className = 'live2d-canvas'
    app.canvas.setAttribute('aria-hidden', 'true')
    await unloading.get(this.modelJsonUrl)
    if (this.destroyed) return
    const model = await engine.Live2DModel.from({ ...settings, url: this.modelJsonUrl }, {
      // Study time keeps the face forward; cursor tracking is driven manually during breaks only.
      autoFocus: false, autoHitTest: false, ticker: app.ticker,
      // Blinking is applied as a multiplier below so it never undoes closed-eye expressions.
      eyeBlink: false, breathDepth: BREATH_DEPTH,
    })
    const modelSettings = (model.internalModel as unknown as { settings?: { textures?: string[]; resolveURL?(path: string): string } }).settings
    if (modelSettings?.textures && modelSettings.resolveURL) {
      // The exact keys the engine passed to Assets.load.
      modelTextures.set(this.modelJsonUrl, modelSettings.textures.map(texture => modelSettings.resolveURL!(texture)))
    }
    if (this.destroyed) {
      // The app (and its ticker) is already gone; nothing else holds this model.
      try { model.destroy({ children: true }) } catch { /* Ticker already destroyed. */ }
      // This stage already gave up its hold; unload when no other stage of the model is left.
      unloadTextures(this.modelJsonUrl)
      return
    }
    this.model = model
    app.stage.addChild(model)
    this.startBlinking(model, settings)
    if (this.held) {
      await this.settleStartPose(model)
      if (this.destroyed) return
    }
    this.mount()
    if (this.lookOverride) {
      this.look(
        clamp(this.lookOverride.x * this.lookOverride.headScale),
        clamp(this.lookOverride.y * this.lookOverride.headScale),
      )
    }
    if (this.expression) void this.applyExpression()
    this.setStatus('ready')
  }

  private startBlinking(model: Live2DModel, settings: ModelSettings) {
    const group = settings.Groups?.find((value) => value?.Name === 'EyeBlink')
    const ids = group?.Ids?.length ? group.Ids : FALLBACK_EYE_BLINK_IDS
    const core = (model.internalModel as unknown as { coreModel: CoreModel }).coreModel
    const eyes: number[] = []
    let eyeBallXIndex = -1
    let eyeBallYIndex = -1
    let angleZIndex = -1
    let mouthIndex = -1
    const faceIndex = { angleX: -1, angleY: -1, angleZ: -1, bodyAngleX: -1, eyeLOpen: -1, eyeROpen: -1, mouthOpen: -1 }
    const FACE_IDS: Record<string, keyof typeof faceIndex> = {
      ParamAngleX: 'angleX', ParamAngleY: 'angleY', ParamAngleZ: 'angleZ', ParamBodyAngleX: 'bodyAngleX',
      ParamEyeLOpen: 'eyeLOpen', ParamEyeROpen: 'eyeROpen', ParamMouthOpenY: 'mouthOpen',
    }
    for (let index = 0; index < core.getParameterCount(); index++) {
      const id = core.getParameterId(index).getString().s
      if (FACE_IDS[id]) faceIndex[FACE_IDS[id]] = index
      if (ids.includes(id)) eyes.push(index)
      else if (id === 'ParamEyeBallX') eyeBallXIndex = index
      else if (id === 'ParamEyeBallY') eyeBallYIndex = index
      else if (id === 'ParamAngleZ') angleZIndex = index
      else if (id === 'ParamMouthOpenY') mouthIndex = index
    }
    /** Blends a parameter toward the face's value by the following's weight (0 leaves the model's own value). */
    const follow = (key: keyof typeof faceIndex, face: AvatarFaceParams) => {
      const index = faceIndex[key]
      if (index < 0) return
      const value = core.getParameterValueByIndex(index)
      core.setParameterValueByIndex(index, value + (face[key] - value) * face.weight)
    }
    // The face's head angles go in where the library adds the cursor focus: after motions and expressions (and after
    // the values a frame starts from are saved, so nothing carries into the next frame) and before physics, so hair and
    // accessories swing with the head. The library calls `updateFocus` once per model update.
    const internal = model.internalModel as unknown as { updateFocus?: () => void }
    const updateFocus = internal.updateFocus?.bind(internal)
    if (updateFocus) {
      internal.updateFocus = () => {
        this.face = this.faceSource?.() ?? null
        if (this.face) for (const key of ['angleX', 'angleY', 'angleZ', 'bodyAngleX'] as const) follow(key, this.face)
        updateFocus()
      }
    }
    model.internalModel.on('beforeModelUpdate', () => {
      // A voice playing opens the mouth by its level; after motions and expressions, so it wins over a closed mouth.
      const level = mouthIndex >= 0 ? this.mouthSource?.() : null
      if (typeof level === 'number') core.setParameterValueByIndex(mouthIndex, Math.max(core.getParameterValueByIndex(mouthIndex), level))
      if (eyes.length) {
        const step = stepBlink(this.blink, performance.now())
        this.blink = step.state
        if (step.factor < 1) {
          for (const index of eyes) core.setParameterValueByIndex(index, core.getParameterValueByIndex(index) * step.factor)
        }
      }
      // The user's own eyes and mouth (the 「나」 avatar following the camera) win over the idle blink and the
      // recording mouth while the face is seen; they fade back as it is lost (face-follow.ts).
      const face = this.face
      if (face) for (const key of ['eyeLOpen', 'eyeROpen', 'mouthOpen'] as const) follow(key, face)
      // Only apply extra eye/tilt offsets when lookAt() override is used (zero effect on existing callers).
      const ov = this.lookOverride
      const targetExtraX = ov ? clamp(ov.x * ov.eyeScale) - clamp(ov.x * ov.headScale) : 0
      const targetExtraY = ov ? clamp(ov.y * ov.eyeScale) - clamp(ov.y * ov.headScale) : 0
      const targetTilt = ov ? ov.tiltDeg : 0
      if (
        ov ||
        Math.abs(this.lookAnim.extraEyeX) > 0.002 ||
        Math.abs(this.lookAnim.extraEyeY) > 0.002 ||
        Math.abs(this.lookAnim.tiltDeg) > 0.02
      ) {
        const ease = 0.16
        this.lookAnim.extraEyeX += (targetExtraX - this.lookAnim.extraEyeX) * ease
        this.lookAnim.extraEyeY += (targetExtraY - this.lookAnim.extraEyeY) * ease
        this.lookAnim.tiltDeg += (targetTilt - this.lookAnim.tiltDeg) * ease
        if (eyeBallXIndex >= 0 && Math.abs(this.lookAnim.extraEyeX) > 0.001) {
          core.setParameterValueByIndex(eyeBallXIndex, clamp(core.getParameterValueByIndex(eyeBallXIndex) + this.lookAnim.extraEyeX))
        }
        if (eyeBallYIndex >= 0 && Math.abs(this.lookAnim.extraEyeY) > 0.001) {
          core.setParameterValueByIndex(eyeBallYIndex, clamp(core.getParameterValueByIndex(eyeBallYIndex) + this.lookAnim.extraEyeY))
        }
        if (angleZIndex >= 0 && Math.abs(this.lookAnim.tiltDeg) > 0.01) {
          core.setParameterValueByIndex(angleZIndex, core.getParameterValueByIndex(angleZIndex) + this.lookAnim.tiltDeg)
        }
      }
    })
  }

  /**
   * The held start frame: idle motions are kept from starting and the model is stepped a fixed number of fixed-length
   * frames from its defaults (pose, physics and breathing settle), face forward and eyes open. The same steps give the
   * same picture every time, so the pre-rendered poster and the first drawn frame match.
   */
  private async settleStartPose(model: Live2DModel) {
    type Motions = { groups: { idle: string }; startMotion(group: string, index: number, priority: number): Promise<boolean> }
    const motions = model.internalModel.motionManager as unknown as Motions
    // Time the ticker may have counted before the hold took over is dropped.
    const clock = model as unknown as { deltaTime: number; elapsedTime: number }
    clock.deltaTime = 0
    // The first idle motion, always (left alone, the library picks one at random). A model without one starts still.
    await motions.startMotion(motions.groups.idle, 0, IDLE_PRIORITY).catch(() => false)
    this.blink = createBlinkState(performance.now())
    for (let frame = 1; frame <= START_POSE_FRAMES; frame++) {
      model.internalModel.update(START_POSE_FRAME_MS, frame * START_POSE_FRAME_MS)
    }
    // The model's own clock goes on from the start frame (motions are timed by it).
    clock.deltaTime = 0
    clock.elapsedTime = START_POSE_FRAMES * START_POSE_FRAME_MS
  }

  /** Ends a held start: the ticker and blinking go on from the start frame, in the same idle motion (no jump). */
  play() {
    if (!this.held) return
    this.held = false
    this.blink = createBlinkState(performance.now())
    const app = this.app
    if (app && this.model && this.hosts.length && !this.paused && !this.frameWindow) app.ticker.start()
  }

  /** The most recently mounted tile shows the model; earlier tiles keep their place in line. */
  attach(host: HTMLElement) {
    this.hosts = [...this.hosts.filter((value) => value !== host), host]
    this.mount()
  }
  detach(host: HTMLElement) {
    this.hosts = this.hosts.filter((value) => value !== host)
    this.mount()
  }

  private mount() {
    const app = this.app
    const host = this.hosts.at(-1)
    this.observer?.disconnect()
    this.stopExternalFrames()
    if (!app || !this.model) return
    if (!host) {
      app.canvas.remove()
      app.ticker.stop()
      return
    }
    if (app.canvas.parentElement !== host) host.append(app.canvas)
    this.observer ??= new ResizeObserver(() => this.place())
    this.observer.observe(host)
    const view = host.ownerDocument?.defaultView
    if (view && typeof window !== 'undefined' && view !== window) {
      // The model and canvas are shared. PiP's visible window drives the same ticker
      // so background throttling of the original tab does not freeze the character.
      app.ticker.stop()
      this.frameWindow = view
      const tick = () => {
        if (this.frameWindow !== view || this.destroyed) return
        app.ticker.update(performance.now())
        this.externalFrame = view.requestAnimationFrame(tick)
      }
      this.externalFrame = view.requestAnimationFrame(tick)
    } else if (!this.paused && !this.held) app.ticker.start()
    this.place()
  }

  private stopExternalFrames() {
    if (this.frameWindow && typeof this.externalFrame === 'number') this.frameWindow.cancelAnimationFrame(this.externalFrame)
    this.frameWindow = null
    this.externalFrame = null
  }

  /**
   * Fits the model to its tile. The first size on a host resizes the buffer at once; later changes keep the current
   * buffer (centered and clipped by the tile, see live2d.css) until the size settles, then resize once.
   */
  private place(settled = false) {
    const app = this.app
    const model = this.model
    const host = this.hosts.at(-1)
    if (!app || !model || !host) return
    const width = host.clientWidth
    const height = host.clientHeight
    if (!width || !height) return
    const resolution = renderPixelRatio(this.maxResolution, host.ownerDocument?.defaultView ?? undefined)
    if (app.renderer.width !== width || app.renderer.height !== height || app.renderer.resolution !== resolution) {
      clearTimeout(this.settleTimer)
      this.settleTimer = undefined
      if (settled || this.sizedHost !== host) {
        app.renderer.resize(width, height, resolution)
        this.sizedHost = host
      } else {
        this.settleTimer = setTimeout(() => { this.settleTimer = undefined; this.place(true) }, RESIZE_SETTLE_MS)
      }
    }
    if (this.frame && this.figure === undefined) this.figure = measureFigure(model.internalModel as unknown as FigureSource)
    const { originalWidth, originalHeight } = model.internalModel
    const isCallTile =
      typeof host.closest === 'function' &&
      Boolean(host.closest('.connection-mate, .desktop-mate-stage, .mate-detail-portrait, .mate-welcome-stage'))
    const placement = this.frame && this.figure
      ? this.frame(width, height, this.figure)
      : computeStagePlacement(
        width,
        height,
        originalWidth,
        originalHeight,
        this.layout,
        isCallTile ? 'call-height' : 'contain',
      )
    model.scale.set(placement.scale)
    model.anchor.set(0.5, 0.5)
    // Canvas coordinates: the canvas is centered on the tile, so its center is the tile's center.
    model.position.set(
      app.renderer.width / 2 + (placement.centerX - width / 2),
      app.renderer.height / 2 + (placement.centerY - height / 2),
    )
    // ResizeObserver runs after the ticker's animation frame. Resizing clears
    // the canvas, so repaint the newly placed model before the browser presents it.
    app.render()
  }

  /** Breaks only: the face follows the cursor. Turning it off eases the face back to the front. */
  /** The mouth follows a voice (`level` 0–1, null while none plays); read once per model update. */
  setMouthSource(source: (() => number | null) | null) {
    this.mouthSource = source
  }

  /**
   * The head, eyes and mouth follow the user's face (the 「나」 avatar with the camera on, face-follow.ts), read once per
   * model update; `null` from the source, or no source, leaves the model to its idle motion.
   */
  setFaceSource(source: (() => AvatarFaceParams | null) | null) {
    this.faceSource = source
    if (!source) this.face = null
  }

  setTracking(enabled: boolean) {
    if (this.tracking === enabled) return
    this.tracking = enabled
    if (enabled) window.addEventListener('pointermove', this.onPointerMove, { passive: true })
    else {
      window.removeEventListener('pointermove', this.onPointerMove)
      if (!this.lookOverride) this.look(0, 0)
    }
  }

  /** Overrides cursor tracking with a fixed normalized gaze target (-1..1) and optional eye/head split. */
  lookAt(x: number, y: number, options?: Live2DLookOptions) {
    const headScale = options?.headScale ?? 1
    const eyeScale = options?.eyeScale ?? 1
    const tiltDeg = options?.tiltDeg ?? 0
    this.lookOverride = { x: clamp(x), y: clamp(y), headScale, eyeScale, tiltDeg }
    this.look(clamp(this.lookOverride.x * headScale), clamp(this.lookOverride.y * headScale))
  }

  /** Clears a fixed gaze override and resumes cursor tracking (or returns to front if tracking is off). */
  clearLookOverride() {
    if (!this.lookOverride) return
    this.lookOverride = null
    if (!this.tracking) this.look(0, 0)
  }

  /** Pauses or resumes the Pixi ticker when the tab is hidden. */
  setPaused(paused: boolean) {
    if (this.paused === paused) return
    this.paused = paused
    const app = this.app
    if (!app || !this.hosts.length || this.frameWindow) return
    if (paused) app.ticker.stop()
    else if (!this.held) app.ticker.start()
  }

  private onPointerMove = (event: PointerEvent) => {
    if (this.lookOverride) return
    const canvas = this.app?.canvas
    if (!canvas?.isConnected) return
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const x = (event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2)
    const y = (rect.top + rect.height * FOCUS_ORIGIN_Y - event.clientY) / (rect.height / 2)
    this.look(clamp(x) * FOCUS_STRENGTH, clamp(y) * FOCUS_STRENGTH)
  }

  /** The focus controller eases toward the target, so leaving a break returns to the front smoothly. */
  private look(x: number, y: number) {
    this.model?.internalModel.focusController.focus(x, y)
  }

  /** `file` is relative to the model folder (as the server sends it); `null` fades back to the default face. */
  setExpression(file: string | null) {
    this.expression = file
    void this.applyExpression()
  }

  private async applyExpression() {
    const manager = this.model?.internalModel.motionManager.expressionManager as unknown as ExpressionManager | undefined
    if (!manager) return
    const file = this.expression
    if (file === null) {
      manager.reserveExpressionIndex = -1
      manager.resetExpression()
      // The library keeps the old face as "current" after a reset, which would block showing it again.
      manager.currentExpression = manager.defaultExpression
      return
    }
    let index = manager.definitions.findIndex((definition) => definition.File === file)
    if (index < 0) index = manager.definitions.push({ Name: file, File: file }) - 1
    try {
      await manager.setExpression(index)
    } catch (error) {
      console.warn('Live2D 표정을 적용하지 못했어요.', error)
    }
  }

  private teardown() {
    this.stopExternalFrames()
    window.removeEventListener('pointermove', this.onPointerMove)
    clearTimeout(this.settleTimer)
    this.settleTimer = undefined
    this.observer?.disconnect()
    this.observer = null
    const app = this.app
    const model = this.model
    this.app = null
    this.model = null
    try {
      // The model unhooks from the ticker on destroy, and Application.destroy tears the ticker down first.
      if (model) {
        model.parent?.removeChild(model)
        model.destroy({ children: true })
      }
      if (app) destroyApp(app)
    } catch (error) {
      console.warn('Live2D 정리 중 문제가 있었어요.', error)
    }
  }

  destroy() {
    if (this.destroyed) return
    this.destroyed = true
    this.teardown()
    this.listeners.clear()
    dropModel(this.modelJsonUrl)
  }
}
