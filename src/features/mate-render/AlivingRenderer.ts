import type { AlivingView } from './aliving-view'
import type { MateRenderStatus, MateRenderer } from './types'
import { loadScriptOnce } from './script-loader.ts'
import { outfitNameFor } from './outfit.ts'
import { MOUTH_IDS, easeMouth, faceWithoutMouth, faceWithoutOpen, isOpenSmile, mouthEaseSeconds, mouthTargets, type MouthPhase } from './mate-mouth.ts'
import { appZoom } from '../../shared/lib/app-zoom.ts'

interface CapsuleV2ModelLike {
  background: [number, number, number, number]
  setView(zoom: number, cx: number, cy: number): void
  draw(): void
}

/** Face parameters for `track` (Live2D standard ids → values in Live2D units); ids left out are not driven. */
export type TrackPose = Readonly<Partial<Record<string, number>>>

export interface CapsuleV2PlayerLike {
  model: CapsuleV2ModelLike
  running: boolean
  raf: number
  last: number
  frame(now: number): void
  setExpression(name: string): boolean
  playMotion(name: string): boolean
  talk(ms: number): boolean
  /** Fades the playing motion out and drops queued ones (used to end talking early). */
  stopMotion?(): void
  /**
   * Drives face parameters directly (Live2D standard ids in Live2D units: `ParamEyeLOpen`, `ParamAngleY`, …). The
   * player holds the values only for a short moment (it is meant for camera tracking), so callers send them every frame.
   */
  track?(params: TrackPose): void
  /** Reaction table lookup (`reactions.default.json`): expression + hold + talk for a backend trigger. */
  react?(trigger: string, intensity?: number): unknown
  /** The model's outfits (`model.json` `outfits`): `name` to wear, `label` the server's outfit code. Players before 11-29 have none. */
  readonly outfits?: readonly { name?: string; label?: string }[]
  /** Wears an outfit by `name` (`'default'`: the picture's own), cross-faded (0.6 s); false for an unknown name. */
  setOutfit?(name: string, ms?: number): boolean
  lookAt(x: number, y: number): void
  setView(zoom: number, cx: number, cy: number): void
  destroy(): void
}

export interface CapsuleV2PlayerGlobal {
  create(
    canvas: HTMLCanvasElement,
    modelUrl: string,
    opts?: { reactions?: string; zoom?: number; cx?: number; cy?: number; idle?: boolean },
  ): Promise<CapsuleV2PlayerLike>
}

export { loadScriptOnce }

function getPlayerGlobal(): CapsuleV2PlayerGlobal | null {
  const w = window as unknown as { CapsuleV2Player?: CapsuleV2PlayerGlobal }
  return w.CapsuleV2Player ?? null
}

/** One `talk` motion request while talking; the next one is queued shortly before it ends. */
export const TALK_CHUNK_MS = 1_200
/** Talking never runs longer than this without a new start (a hidden tab can leave typing "on"). */
export const TALK_CAP_MS = 12_000

type WindowWithObserver = Window & { ResizeObserver?: typeof ResizeObserver }

/** Each parameter's rest value from the model (`model.json` `params[].default`). */
function modelDefaults(json: unknown): Record<string, number> {
  const list = (json as { params?: unknown } | null)?.params
  const result: Record<string, number> = {}
  if (!Array.isArray(list)) return result
  for (const item of list as { id?: unknown; default?: unknown }[]) {
    if (typeof item?.id === 'string') result[item.id] = typeof item.default === 'number' ? item.default : 0
  }
  return result
}

/**
 * Aliving2D (chaerin-v2) WebGL2 renderer adapter.
 * Loads `engine.js` -> `player.js` dynamically via `<script>`, sizes the canvas with DPR <= 2,
 * clears background to transparent `[0,0,0,0]`, and pauses RAF when hidden.
 *
 * The canvas (with its WebGL context and player) is created once and moved between hosts, including into a Document
 * Picture-in-Picture window; frames, size observation and pixel-ratio changes then follow the host's window.
 */
export class AlivingRenderer implements MateRenderer {
  private readonly modelUrl: string
  private readonly engineUrl: string
  private readonly playerUrl: string
  private readonly reactionsUrl?: string
  private readonly idle: boolean
  private readonly pixelScale: number
  private readonly maxPixelRatio: number
  private readonly loadScript: (url: string, signal?: AbortSignal) => Promise<void>
  private readonly getPlayer: () => CapsuleV2PlayerGlobal | null
  private readonly listeners = new Set<() => void>()
  /** Ends this renderer's wait on shared script loads when it is destroyed. */
  private readonly bootAbort = new AbortController()

  private status: MateRenderStatus = 'loading'
  private host: HTMLElement | null = null
  private canvas: HTMLCanvasElement | null = null
  private resizeObserver: ResizeObserver | null = null
  private player: CapsuleV2PlayerLike | null = null
  private view: AlivingView | null = null
  private paused = false
  /** 미니 모드(보기 전용) (docs/SAFARI_MINI_MODE.md): the caller steps the frames (`stepFrame`); no loop of our own. */
  private external = false
  private destroyed = false
  private booting = false
  private pendingExpression: string | null | undefined = undefined
  /** The server outfit code to wear (null: the default); undefined: never asked, the model keeps its own. */
  private pendingOutfit: string | null | undefined = undefined
  private pendingLook: { x: number; y: number } | null = null
  private onVisibilityChange: (() => void) | null = null
  private visibilityDocument: Document | null = null
  /** Window whose requestAnimationFrame drives the player (the host's window: a Document PiP window when moved). */
  private loopWindow: Window | null = null
  private pixelRatioQuery: MediaQueryList | null = null
  private talking = false
  private talkStartedAt = 0
  private talkTimer: ReturnType<typeof setTimeout> | undefined
  /** Around talking the renderer owns her mouth (mate-mouth.ts); null: the player's own. */
  private mouthPhase: MouthPhase | null = null
  /** The player's face object this renderer put in (the face without its mouth), and the face it came from. */
  private mouthFace: object | null = null
  private mouthOwnFace: Readonly<Record<string, unknown>> = {}
  private mouthDefaults: Record<string, number> | null = null
  private mouthLastFrame = 0
  /** Faces that open the mouth in a smile are shown shut (`isOpenSmile`); the copy put in for the current face. */
  private readonly closeOpenSmile: boolean
  private smileFace: object | null = null

  constructor(options: {
    modelUrl: string
    engineUrl: string
    playerUrl: string
    reactionsUrl?: string
    initialView?: AlivingView
    /** Engine idle motion toggle (default false until engine head-sway bug is fixed). */
    idle?: boolean
    /**
     * Supersampling: the canvas is drawn at devicePixelRatio × `pixelScale` (capped at `maxPixelRatio`) and the
     * browser scales it down, which smooths hair edges on small stages (the engine draws without MSAA).
     */
    pixelScale?: number
    maxPixelRatio?: number
    /**
     * Never show an open smile (`happy`'s half-open mouth): the face's mouth stays shut, its smile stays. The call
     * screen and PiP (2026-12-01 decision); the login stage keeps the face as drawn.
     */
    closeOpenSmile?: boolean
    /** Test seams: script loading and the player global. */
    loadScript?: (url: string, signal?: AbortSignal) => Promise<void>
    getPlayer?: () => CapsuleV2PlayerGlobal | null
  }) {
    this.modelUrl = options.modelUrl
    this.engineUrl = options.engineUrl
    this.playerUrl = options.playerUrl
    this.reactionsUrl = options.reactionsUrl
    this.view = options.initialView ?? null
    this.idle = options.idle ?? false
    this.pixelScale = options.pixelScale ?? 1
    this.maxPixelRatio = options.maxPixelRatio ?? 2
    this.closeOpenSmile = options.closeOpenSmile ?? false
    this.loadScript = options.loadScript ?? loadScriptOnce
    this.getPlayer = options.getPlayer ?? getPlayerGlobal
  }

  private setStatus(next: MateRenderStatus) {
    if (this.status === next) return
    this.status = next
    for (const listener of this.listeners) listener()
  }

  private syncCanvasSize() {
    const host = this.host
    const canvas = this.canvas
    if (!host || !canvas) return
    // Layout size, not the transformed box: a host inside a CSS 3D transform (the card lying in the my-mates scene)
    // has a skewed bounding box, and a buffer of that shape would stretch the model.
    const cssW = Math.max(1, host.clientWidth)
    const cssH = Math.max(1, host.clientHeight)
    // × the wide-window zoom (app-zoom.ts): the CSS box is drawn that much larger on screen.
    const dpr = Math.min((this.hostWindow().devicePixelRatio || 1) * this.pixelScale, this.maxPixelRatio) * appZoom(this.host?.ownerDocument)
    const bufW = Math.max(1, Math.round(cssW * dpr))
    const bufH = Math.max(1, Math.round(cssH * dpr))
    if (canvas.width !== bufW) canvas.width = bufW
    if (canvas.height !== bufH) canvas.height = bufH
    if (this.player && this.view) {
      this.player.setView(this.view.zoom, this.view.cx, this.view.cy)
    }
  }

  private hostWindow(): Window {
    return this.host?.ownerDocument?.defaultView ?? window
  }

  /**
   * Re-sizes the buffer when the host window's pixel ratio changes (a PiP window dragged to another screen, browser
   * zoom). `(resolution: Xdppx)` matches only the current ratio, so the query is renewed after every change.
   */
  private watchPixelRatio() {
    this.unwatchPixelRatio()
    const win = this.host?.ownerDocument?.defaultView
    if (!win || typeof win.matchMedia !== 'function') return
    const query = win.matchMedia(`(resolution: ${win.devicePixelRatio || 1}dppx)`)
    query.addEventListener('change', this.onPixelRatioChange)
    this.pixelRatioQuery = query
  }

  private unwatchPixelRatio() {
    this.pixelRatioQuery?.removeEventListener('change', this.onPixelRatioChange)
    this.pixelRatioQuery = null
  }

  private onPixelRatioChange = () => {
    this.syncCanvasSize()
    this.watchPixelRatio()
  }

  private stopLoop() {
    const player = this.player
    if (player?.running) {
      player.running = false
      // The player's own first loop runs on the main window; later loops on `loopWindow`.
      ;(this.loopWindow ?? window).cancelAnimationFrame(player.raf)
    }
    this.loopWindow = null
  }

  /**
   * Runs the player's frames on the host's window. A canvas moved into a Document Picture-in-Picture window keeps
   * animating there even while the original tab is hidden or throttled.
   */
  private applyPauseState() {
    const player = this.player
    if (!player || this.status === 'error') return
    const host = this.host
    const shouldPause = this.external || this.paused || !host || Boolean(host.ownerDocument?.hidden)
    if (shouldPause) {
      this.stopLoop()
      return
    }
    const win = this.hostWindow()
    if (player.running && this.loopWindow === win) return
    this.stopLoop()
    if (this.destroyed) return
    player.running = true
    player.last = performance.now()
    this.loopWindow = win
    const tick = () => {
      // The player was created in this realm; keep its clock when PiP schedules frames.
      const now = performance.now()
      if (!player.running || this.destroyed || this.loopWindow !== win) return
      try {
        // The mouth moves only by the talk motion (`setTalking`). Nothing is `track`ed here: a tracked pose makes the
        // player stop glancing around by itself for half a second, so a pose sent every frame would freeze her head.
        this.steerMouth(player, now)
        player.frame(now)
      } catch (error) {
        this.failRendering(error)
        return
      }
      player.raf = win.requestAnimationFrame(tick)
    }
    player.raf = win.requestAnimationFrame(tick)
  }

  /**
   * 미니 모드(보기 전용) (Safari video PiP): while on, the caller draws every frame with `stepFrame` — also while the tab is hidden, where the
   * window has no animation frames — and copies the canvas in the same task (the WebGL buffer is not preserved, so a
   * later copy can be blank). Off: the host window's own loop again.
   */
  setExternalFrames(on: boolean) {
    if (this.external === on) return
    this.external = on
    if (on && this.player) this.player.last = performance.now()
    this.applyPauseState()
  }

  /** One frame now; the canvas to copy in this same task, or null (not ready, broken, not attached, or not external). */
  stepFrame(now: number): HTMLCanvasElement | null {
    const player = this.player
    if (!this.external || !player || !this.host || this.destroyed || this.status !== 'ready') return null
    try {
      this.steerMouth(player, now)
      player.frame(now)
    } catch (error) {
      this.failRendering(error)
      return null
    }
    return this.canvas
  }

  /** A frame threw: stop drawing and report `error` so the screen falls back to the still image. */
  private failRendering(error: unknown) {
    console.warn('v2 모델을 그리지 못했어요.', error)
    this.stopLoop()
    this.setTalking(false)
    this.setStatus('error')
  }

  private async boot(canvas: HTMLCanvasElement) {
    const signal = this.bootAbort.signal
    try {
      await this.loadScript(this.engineUrl, signal)
      if (this.destroyed) return
      await this.loadScript(this.playerUrl, signal)
      if (this.destroyed) return

      const api = this.getPlayer()
      if (!api) throw new Error('CapsuleV2Player global not found after loading scripts')

      this.syncCanvasSize()
      const player = await api.create(canvas, this.modelUrl, {
        reactions: this.reactionsUrl,
        idle: this.idle,
        ...(this.view ? { zoom: this.view.zoom, cx: this.view.cx, cy: this.view.cy } : {}),
      })
      if (this.destroyed) {
        // Created after the renderer was dropped: stop its own loop and free it.
        player.running = false
        player.destroy()
        return
      }

      // Engine defaults to opaque white [1,1,1,1]; force transparent canvas background.
      player.model.background = [0, 0, 0, 0]
      if (this.view) {
        player.setView(this.view.zoom, this.view.cx, this.view.cy)
      }
      this.player = player

      if (this.pendingExpression !== undefined) {
        player.setExpression(this.pendingExpression ?? 'neutral')
      }
      this.applyOutfit(player)
      if (this.pendingLook) {
        player.lookAt(this.pendingLook.x, this.pendingLook.y)
      }

      this.setStatus('ready')
      this.applyPauseState()
      if (this.talking) this.talkChunk()
    } catch {
      if (!this.destroyed) this.setStatus('error')
    }
  }

  /**
   * Shows the model in `host`. The canvas (and its WebGL context and player) is created once and moved between hosts,
   * including into another document (Document PiP), so a move never reloads the model.
   */
  attach(host: HTMLElement): void {
    if (this.destroyed) return
    if (this.host === host && this.canvas?.parentElement === host) return
    this.detach()
    this.host = host

    const canvas = this.ensureCanvas()
    host.append(canvas)

    this.syncCanvasSize()
    // The observer comes from the host's window: one from the original tab stops reporting a PiP window's resizes
    // while that tab is hidden.
    const Observer = (host.ownerDocument?.defaultView as WindowWithObserver | null)?.ResizeObserver ?? ResizeObserver
    this.resizeObserver = new Observer(() => this.syncCanvasSize())
    this.resizeObserver.observe(host)
    this.watchPixelRatio()

    const doc = host.ownerDocument ?? document
    this.onVisibilityChange = () => this.applyPauseState()
    this.visibilityDocument = doc
    doc.addEventListener('visibilitychange', this.onVisibilityChange)

    if (!this.player) {
      this.startBoot(canvas)
    } else {
      this.applyPauseState()
      // A moved or resized buffer is blank until the next frame: draw at once.
      try { this.player.model.draw() } catch { /* Drawn on the next frame. */ }
    }
  }

  private onContextLost = (event: Event) => {
    event.preventDefault()
    if (!this.destroyed) this.failRendering(new Error('WebGL context lost'))
  }

  private ensureCanvas(): HTMLCanvasElement {
    if (this.canvas) return this.canvas
    const canvas = document.createElement('canvas')
    canvas.style.width = '100%'
    canvas.style.height = '100%'
    canvas.style.display = 'block'
    canvas.style.background = 'transparent'
    canvas.setAttribute('aria-hidden', 'true')
    canvas.addEventListener?.('webglcontextlost', this.onContextLost)
    this.canvas = canvas
    return canvas
  }

  private startBoot(canvas: HTMLCanvasElement) {
    if (this.booting || this.player || this.destroyed) return
    this.booting = true
    void this.boot(canvas)
  }

  /**
   * Loads the engine and model before any host exists (the connection prepares the model before the call screen
   * mounts). The canvas stays offscreen and does not animate until `attach`.
   */
  preload(): void {
    if (this.destroyed) return
    this.startBoot(this.ensureCanvas())
  }

  /** Takes the canvas out of its host and stops drawing; the model stays loaded for the next `attach`. */
  detach(): void {
    this.resizeObserver?.disconnect()
    this.resizeObserver = null
    this.unwatchPixelRatio()
    if (this.onVisibilityChange) {
      this.visibilityDocument?.removeEventListener('visibilitychange', this.onVisibilityChange)
      this.onVisibilityChange = null
      this.visibilityDocument = null
    }
    this.canvas?.remove()
    this.host = null
    this.stopLoop()
  }

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    this.bootAbort.abort()
    this.setTalking(false)
    // Stop the loop while the player (and the window its frame was requested on) is still known.
    this.stopLoop()
    this.detach()
    const player = this.player
    this.player = null
    try {
      player?.destroy()
    } catch {
      // Already torn down.
    }
    if (this.canvas) {
      this.canvas.removeEventListener?.('webglcontextlost', this.onContextLost)
      // Only release a WebGL context when a player actually created one; calling getContext() before boot creates a new one.
      if (player) {
        try {
          this.canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
        } catch {
          // Ignore if context is already lost
        }
      }
    }
    this.canvas = null
    this.listeners.clear()
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getStatus(): MateRenderStatus {
    return this.status
  }

  setPaused(paused: boolean): void {
    this.paused = paused
    this.applyPauseState()
  }

  lookAt(x: number, y: number): void {
    this.pendingLook = { x, y }
    this.player?.lookAt(x, y)
  }

  /** True once the model is ready and its player can take `track` poses. */
  canTrack(): boolean {
    return this.status === 'ready' && typeof this.player?.track === 'function'
  }

  /**
   * Sets face parameters for this moment (Live2D standard ids in Live2D units, e.g. `{ ParamEyeLOpen: 0,
   * ParamAngleY: -20 }`). The player keeps them only briefly, so send a pose every frame while driving the face and
   * simply stop sending to hand it back (blinks, gaze, expressions return on their own). Nothing is remembered for a
   * later attach. Returns false (and does nothing) before the model is ready, after destroy, or when the player has
   * no `track`. Used by the login stage only: while poses come the player's own glances around stop, so the call
   * screen never tracks (its mouth is the talk motion, `setTalking`).
   */
  track(params: TrackPose): boolean {
    if (this.destroyed || !this.canTrack()) return false
    try {
      this.player?.track?.(params)
      return true
    } catch {
      return false
    }
  }

  /**
   * Where the player has these parameters now (its own ids, e.g. `angleX`, in its units), without the pose the
   * current expression adds on top, so a caller can start driving them with `track` (which takes the same ids) from
   * there instead of jumping. Null before the model is ready, or when the player does not expose its parameters; ids it
   * does not have are left out.
   */
  readParams(ids: readonly string[]): Record<string, number> | null {
    if (this.destroyed || this.status !== 'ready') return null
    const player = this.player as (CapsuleV2PlayerLike & { model: { params?: unknown }; poseNow?: unknown }) | null
    const params = player?.model?.params
    if (!params || typeof params !== 'object') return null
    const added = player.poseNow && typeof player.poseNow === 'object' ? (player.poseNow as Record<string, unknown>) : {}
    const result: Record<string, number> = {}
    for (const id of ids) {
      const value = (params as Record<string, unknown>)[id]
      if (typeof value !== 'number' || !Number.isFinite(value)) continue
      const pose = added[id]
      result[id] = value - (typeof pose === 'number' && Number.isFinite(pose) ? pose : 0)
    }
    return result
  }

  setExpression(name: string | null): void {
    this.pendingExpression = name
    this.player?.setExpression(name ?? 'neutral')
  }

  talk(ms: number): void {
    if (ms > 0) this.player?.talk(ms)
  }

  /**
   * What the mate wears (2026-11-29): the server's outfit code (16 · 17 `outfit.code`), matched to the model's
   * `outfits[].label`; null or no match wears `default`. Kept for a player still loading and worn once it is ready; the
   * same player moves between hosts (PiP), so the outfit goes with it. A player without outfits, or one that throws,
   * is left as it is. `ms`: the cross-fade (the player's own default when omitted).
   */
  setOutfit(code: string | null, ms?: number): void {
    if (this.destroyed) return
    this.pendingOutfit = code
    if (this.player) this.applyOutfit(this.player, ms)
  }

  /** The outfit code last asked for (null: the default); undefined: never asked, the model wears its own. */
  outfitCode(): string | null | undefined {
    return this.pendingOutfit
  }

  private applyOutfit(player: CapsuleV2PlayerLike, ms?: number) {
    if (this.pendingOutfit === undefined) return
    try {
      if (typeof player.setOutfit !== 'function') return
      const name = outfitNameFor(player.outfits, this.pendingOutfit)
      if (ms === undefined) player.setOutfit(name)
      else player.setOutfit(name, ms)
    } catch {
      // An engine without working outfits: the model keeps what it wears.
    }
  }

  /**
   * Moves the mouth (the model's talk motion) while she speaks: ConnectionPage decides when (mate-talking.ts: her voice
   * playing, or her line typing when there is no voice). Talking runs as short queued `talk` chunks, so turning it off
   * (or the cap) ends it within a chunk.
   */
  setTalking(active: boolean): void {
    if (this.destroyed && active) return
    if (active === this.talking) {
      // A new line while talking restarts the cap.
      if (active) this.talkStartedAt = performance.now()
      return
    }
    this.talking = active
    clearTimeout(this.talkTimer)
    this.talkTimer = undefined
    if (active) {
      this.mouthPhase = 'talking'
      this.talkStartedAt = performance.now()
      this.talkChunk()
    } else {
      if (this.mouthPhase) this.mouthPhase = 'after'
      try { this.player?.stopMotion?.() } catch { /* The motion ends on its own. */ }
    }
  }

  isTalking(): boolean {
    return this.talking
  }

  private talkChunk() {
    clearTimeout(this.talkTimer)
    this.talkTimer = undefined
    if (!this.talking || this.destroyed) return
    if (performance.now() - this.talkStartedAt >= TALK_CAP_MS) {
      this.talking = false
      if (this.mouthPhase) this.mouthPhase = 'after'
      return
    }
    // Before the model is ready the timer keeps time; the first chunk plays once the player exists.
    if (this.status !== 'error') this.player?.talk(TALK_CHUNK_MS)
    this.talkTimer = setTimeout(() => this.talkChunk(), TALK_CHUNK_MS - 150)
  }

  /**
   * Before each frame while the renderer owns her mouth (mate-mouth.ts): keeps the face's own `mouthOpen`/`mouthForm`
   * out of the player's expression and eases the mouth ids to their targets. A new face (any `setExpression`, also one
   * from a reaction) seen after talking has ended hands the mouth back to the player — shut, when it is an open smile
   * and `closeOpenSmile` is on. Reaches into the player's `expr` and model parameters; a player without them is left
   * alone.
   */
  private steerMouth(player: CapsuleV2PlayerLike, now: number) {
    if (!this.mouthPhase && !this.closeOpenSmile) return
    const inner = player as CapsuleV2PlayerLike & { expr?: unknown; model: { params?: unknown; set?: unknown; json?: unknown } }
    const params = inner.model.params as Record<string, unknown> | undefined
    const set = inner.model.set
    if (!params || typeof params !== 'object' || typeof set !== 'function' || !inner.expr || typeof inner.expr !== 'object') return
    const dt = this.mouthLastFrame ? (now - this.mouthLastFrame) / 1000 : 1 / 60
    this.mouthLastFrame = now
    const write = (id: string, target: number, tau?: number) => {
      const value = params[id]
      if (typeof value === 'number' && Number.isFinite(value)) set.call(inner.model, id, easeMouth(value, target, dt, tau))
    }
    if (this.mouthPhase && inner.expr !== this.mouthFace) {
      if (this.mouthPhase === 'after' && this.mouthFace) {
        // A fresh face after talking: hers again, eased from the closed mouth by the player.
        this.releaseMouth()
      } else {
        this.mouthOwnFace = inner.expr as Record<string, unknown>
        this.mouthFace = faceWithoutMouth(this.mouthOwnFace)
        inner.expr = this.mouthFace
      }
    }
    if (!this.mouthPhase) {
      // Not talking: only an open smile is changed, its mouth eased shut (the expression's own fade does the same).
      if (inner.expr !== this.smileFace) {
        this.smileFace = null
        if (!isOpenSmile(inner.expr)) return
        this.smileFace = faceWithoutOpen(inner.expr as Record<string, unknown>)
        inner.expr = this.smileFace
      }
      write('mouthOpen', 0)
      return
    }
    const defaults = this.mouthDefaults ??= modelDefaults(inner.model.json)
    const open = typeof params.mouthOpen === 'number' ? params.mouthOpen : 0
    const targets = mouthTargets(this.mouthPhase, this.mouthOwnFace, defaults, open)
    for (const id of MOUTH_IDS) write(id, targets[id], mouthEaseSeconds(this.mouthPhase, id))
  }

  private releaseMouth() {
    this.mouthPhase = null
    this.mouthFace = null
    this.mouthOwnFace = {}
  }

  /** Plays a reaction from the reaction table; false when the player has no table or no matching trigger. */
  react(trigger: string, intensity = 1): boolean {
    const player = this.player
    if (!player?.react || !this.reactionsUrl) return false
    try {
      return player.react(trigger, intensity) !== false
    } catch {
      return false
    }
  }

  setView(zoom: number, cx: number, cy: number): void {
    this.view = { zoom, cx, cy }
    this.player?.setView(zoom, cx, cy)
  }
}
