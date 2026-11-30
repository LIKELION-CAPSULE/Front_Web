import {
  AmbientLight, CanvasTexture, Color, DirectionalLight, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, NoToneMapping, PerspectiveCamera, Scene, ShaderMaterial, Shape, ShapeGeometry,
  SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
} from 'three'
import type { BufferGeometry, Material, Texture } from 'three'
import { renderPixelRatio } from '../../../shared/lib/app-zoom.ts'
import {
  bankbookSchedule, countedBalance, glassLeft, lettersShown, nicknameLetters, stepSpring, toRadians,
  type BankbookMotion, type SpringState,
} from './bankbook-motion.ts'
import { loadLogo, paintCover, paintPage, readBankbookPalette, rgbOf, type BankbookPalette } from './bankbook-faces.ts'

/**
 * 캡슐 크레딧 통장: a real-time 3D bankbook beside the balance on 내 크레딧, built in code (no model file): the page
 * block and the cover are two rounded slabs; the cover hangs on the top edge and swings open when the book is clicked
 * (the component calls setOpen; a hover lifts it a little, setPeek). The cover's face is a
 * GLSL gradient (the capsule's lavender into the service violet) that drifts slowly under a faint paper grain, with the
 * official CAPSULE lockup on it. The inside page is a canvas texture: the lockup, the nickname written letter by
 * letter and the balance counted up. Motion values: bankbook-motion.ts.
 *
 * Renders only on screen with the tab visible; under reduced motion still frames (closed, or open at once). Units: the
 * closed book is 3.2 × 1.7, centred on the page block's face, y up, the camera on +z.
 */

export type BankbookContent = { nickname: string; balance: number }

export type BankbookSceneOptions = {
  host: HTMLElement
  /** Element whose pointer moves tilt the book after it lands. */
  pointerTarget: HTMLElement
  motion: BankbookMotion
  content: BankbookContent
  reducedMotion: boolean
  /** performance.now() when the page entered: the timeline's zero. */
  startedAt: number
  /** Official lockups (white for the cover, colour for the page). */
  logos: { white: string; color: string }
  /** The frosted glass left over the book (1 → 0) while it falls. */
  onGlass?: (amount: number) => void
  onContextFailure?: () => void
  onFirstFrame?: () => void
}

export type BankbookStats = { triangles: number; calls: number; dpr: number; animating: boolean }

export type BankbookSceneController = {
  setContent(content: BankbookContent): void
  /** Open (the first time also writes the nickname and counts the balance) or close the cover. */
  setOpen(open: boolean): void
  /** The pointer or the focus is on the book: the closed cover lifts a little. */
  setPeek(peek: boolean): void
  setReducedMotion(value: boolean): void
  /** On screen and the tab visible: the loop may run. */
  setRunning(running: boolean): void
  stats(): BankbookStats
  dispose(): void
}

const WIDTH = 3.2
const HEIGHT = 1.7
const CORNER = 0.16
const PAGE_DEPTH = 0.12
const COVER_DEPTH = 0.035
const COVER_GAP = 0.006
const MAX_DPR = 2
/**
 * What the camera frames (units): the closed book, and the open book with its cover leaning up behind the page. The
 * camera eases between the two with the cover.
 */
const VIEW_CLOSED = { width: 4.5, height: 3.3, centerY: 0.18 } as const
const VIEW_OPEN = { width: 4.6, height: 4.0, centerY: 0.82 } as const
/** Idle (everything settled): the drifting gradient needs no more than this. */
const IDLE_FRAME_MS = 1000 / 30
/** A balance that changes after the entry counts over this long. */
const RECOUNT_MS = 600

function roundedRect(x: number, y: number, width: number, height: number, radius: number) {
  const shape = new Shape()
  shape.moveTo(x + radius, y)
  shape.lineTo(x + width - radius, y)
  shape.quadraticCurveTo(x + width, y, x + width, y + radius)
  shape.lineTo(x + width, y + height - radius)
  shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height)
  shape.lineTo(x + radius, y + height)
  shape.quadraticCurveTo(x, y + height, x, y + height - radius)
  shape.lineTo(x, y + radius)
  shape.quadraticCurveTo(x, y, x + radius, y)
  return shape
}

/** A shape's face with its uv spread over the shape's box (ShapeGeometry's uv is the raw x, y). */
function faceGeometry(shape: Shape, originX: number, originY: number) {
  const geometry = new ShapeGeometry(shape, 12)
  const position = geometry.getAttribute('position')
  const uv = geometry.getAttribute('uv')
  for (let index = 0; index < position.count; index++) {
    uv.setXY(index, (position.getX(index) - originX) / WIDTH, (position.getY(index) - originY) / HEIGHT)
  }
  uv.needsUpdate = true
  return geometry
}

const vec3 = (color: string) => new Vector3(...rgbOf(color))

/**
 * The cover material, on both caps of a slab: uv from the position (so the extruded caps need no uv of their own).
 * The front cap (+z) carries the logo texture; the back cap is dimmed by `uBackDim` (the inside of the cover). Colours
 * stay in sRGB end to end (no colour-space chunk), as the tokens are written.
 */
function coverMaterial(palette: BankbookPalette, logo: Texture | null, origin: Vector2, backDim: number) {
  return new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOrigin: { value: origin },
      uSize: { value: new Vector2(WIDTH, HEIGHT) },
      uTop: { value: vec3(palette.capsuleLight) },
      uMid: { value: vec3(palette.capsuleTint) },
      uLow: { value: vec3(palette.primary) },
      uDeep: { value: vec3(palette.roof) },
      uInk: { value: vec3(palette.ink) },
      uLogo: { value: logo },
      uLogoAmount: { value: logo ? 1 : 0 },
      uBackDim: { value: backDim },
    },
    vertexShader: /* glsl */ `
      uniform vec2 uOrigin;
      uniform vec2 uSize;
      varying vec2 vUv;
      varying float vFront;
      void main() {
        vUv = (position.xy - uOrigin) / uSize;
        vFront = step(0.0, normal.z);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uLow;
      uniform vec3 uDeep;
      uniform vec3 uInk;
      uniform sampler2D uLogo;
      uniform float uLogoAmount;
      uniform float uBackDim;
      varying vec2 vUv;
      varying float vFront;

      // 2D simplex noise (Ashima Arts, MIT).
      vec3 permute(vec3 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
      float snoise(vec2 v) {
        const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
        vec2 i = floor(v + dot(v, C.yy));
        vec2 x0 = v - i + dot(i, C.xx);
        vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
        vec4 x12 = x0.xyxy + C.xxzz;
        x12.xy -= i1;
        i = mod(i, 289.0);
        vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
        vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
        m = m * m;
        m = m * m;
        vec3 x = 2.0 * fract(p * C.www) - 1.0;
        vec3 h = abs(x) - 0.5;
        vec3 ox = floor(x + 0.5);
        vec3 a0 = x - ox;
        m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
        vec3 g;
        g.x = a0.x * x0.x + h.x * x0.y;
        g.yz = a0.yz * x12.xz + h.yz * x12.yw;
        return 130.0 * dot(m, g);
      }
      float fbm(vec2 p) {
        float sum = 0.0;
        float amplitude = 0.5;
        for (int i = 0; i < 4; i++) {
          sum += amplitude * snoise(p);
          p = p * 2.03 + 17.0;
          amplitude *= 0.5;
        }
        return sum;
      }
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

      void main() {
        vec2 uv = clamp(vUv, 0.0, 1.0);
        float t = uTime;
        // The gradient runs top (lavender) to bottom (violet) on both sides: the inside of the cover is seen from its
        // back once open, upside down.
        float down = mix(uv.y, 1.0 - uv.y, vFront);
        // A slow, wide flow: low-frequency warp so the bands bend softly instead of breaking into clouds.
        vec2 warp = vec2(snoise(uv * 0.9 + vec2(0.0, t)), snoise(uv * 0.9 + vec2(3.1, -0.7 * t)));
        // The outside starts a step deeper, so the white lockup on its upper left reads against it.
        float depth = clamp(down + 0.26 * vFront + 0.16 * snoise(uv * 1.2 + warp * 0.6 + 0.4 * t) + 0.05 * fbm(uv * 2.0 - t), 0.0, 1.0);
        vec3 color = mix(uTop, uMid, smoothstep(0.0, 0.4, depth));
        color = mix(color, uLow, smoothstep(0.32, 0.78, depth));
        color = mix(color, uDeep, smoothstep(0.72, 1.1, depth));
        // A soft light wandering over the upper left.
        vec2 light = vec2(0.28 + 0.08 * sin(t * 2.3), 0.72 + 0.06 * cos(t * 1.9));
        color += 0.07 * smoothstep(0.6, 0.0, distance(uv * vec2(1.88, 1.0), light * vec2(1.88, 1.0)));
        // Paper: a fine grain and long soft fibres.
        float grain = hash(floor(uv * vec2(940.0, 500.0)));
        float fibre = snoise(vec2(uv.x * 46.0, uv.y * 3.2)) * 0.5 + 0.5;
        color *= 0.98 + 0.025 * grain + 0.012 * fibre;
        // The edges a touch darker, like a printed cover.
        vec2 edge = min(uv, 1.0 - uv) * vec2(1.88, 1.0);
        color *= 0.9 + 0.1 * smoothstep(0.0, 0.12, min(edge.x, edge.y));
        // Inside of the cover: dimmer and calmer.
        color *= 1.0 - uBackDim * (1.0 - vFront);
        // The lockup, on the front only.
        float logo = texture2D(uLogo, uv).a * uLogoAmount * vFront;
        color = mix(color, uInk, logo);
        gl_FragColor = vec4(color, 1.0);
      }`,
  })
}

export async function createBankbookScene(options: BankbookSceneOptions): Promise<BankbookSceneController> {
  const { host, pointerTarget } = options
  const palette = readBankbookPalette(host)
  // The faces wait for the logos and the font (at most a moment), so nothing swaps in after the book appears.
  const fontReady = Promise.all([
    document.fonts.load(`700 76px ${palette.font}`, '가나다'),
    document.fonts.load(`600 46px ${palette.font}`, '크레딧'),
  ]).catch(() => undefined)
  const [coverLogo, pageLogo] = await Promise.all([
    loadLogo(options.logos.white, 560).catch(() => null),
    loadLogo(options.logos.color, 430).catch(() => null),
    Promise.race([fontReady, new Promise((resolve) => setTimeout(resolve, 1200))]),
  ])

  const motion = options.motion
  let content = { ...options.content }
  let reducedMotion = options.reducedMotion
  let running = true
  let disposed = false
  let contextLost = false
  let raf = 0
  let firstFrame = true

  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  canvas.className = 'credit-bankbook-canvas'
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.setClearColor(0x000000, 0)
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = NoToneMapping
  renderer.setPixelRatio(renderPixelRatio(MAX_DPR))
  host.appendChild(canvas)

  const geometries: BufferGeometry[] = []
  const materials: Material[] = []
  const textures: Texture[] = []
  const keep = <T extends BufferGeometry>(value: T) => (geometries.push(value), value)
  const own = <T extends Material>(value: T) => (materials.push(value), value)

  const scene = new Scene()
  const camera = new PerspectiveCamera(28, 1, 0.1, 50)
  scene.add(new AmbientLight(new Color(palette.ink), 1.1))
  const key = new DirectionalLight(new Color(palette.ink), 1.5)
  key.position.set(-2.5, 3, 4)
  scene.add(key)
  const rim = new DirectionalLight(new Color(palette.accent), 0.9)
  rim.position.set(3, 1, -2)
  scene.add(rim)

  // ── Faces ──
  const coverCanvas = document.createElement('canvas')
  paintCover(coverCanvas, palette, coverLogo)
  const coverTexture = new CanvasTexture(coverCanvas)
  textures.push(coverTexture)
  const pageCanvas = document.createElement('canvas')
  const pageTexture = new CanvasTexture(pageCanvas)
  pageTexture.colorSpace = SRGBColorSpace
  pageTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
  textures.push(pageTexture)

  // ── The book: root (fall, landing pose, pointer tilt) → page block + the cover on its hinge ──
  const root = new Group()
  scene.add(root)

  const pageShape = roundedRect(-WIDTH / 2, -HEIGHT / 2, WIDTH, HEIGHT, CORNER)
  const paperEdge = own(new MeshStandardMaterial({ color: new Color(palette.ink).lerp(new Color(palette.accent), 0.35), roughness: 0.92 }))
  const backCover = own(coverMaterial(palette, null, new Vector2(-WIDTH / 2, -HEIGHT / 2), 0))
  const block = new Mesh(keep(new ExtrudeGeometry(pageShape, { depth: PAGE_DEPTH, bevelEnabled: false, curveSegments: 12 })), [backCover, paperEdge])
  block.position.z = -PAGE_DEPTH
  root.add(block)
  const page = new Mesh(keep(faceGeometry(pageShape, -WIDTH / 2, -HEIGHT / 2)), own(new MeshBasicMaterial({ map: pageTexture, toneMapped: false })))
  page.position.z = 0.002
  root.add(page)

  const hinge = new Group()
  hinge.position.set(0, HEIGHT / 2, 0)
  root.add(hinge)
  const coverShape = roundedRect(-WIDTH / 2, -HEIGHT, WIDTH, HEIGHT, CORNER)
  const coverFace = own(coverMaterial(palette, coverTexture, new Vector2(-WIDTH / 2, -HEIGHT), 0.24))
  const coverEdge = own(new MeshStandardMaterial({ color: new Color(palette.primary), roughness: 0.7 }))
  const cover = new Mesh(keep(new ExtrudeGeometry(coverShape, { depth: COVER_DEPTH, bevelEnabled: false, curveSegments: 12 })), [coverFace, coverEdge])
  cover.position.z = COVER_GAP
  hinge.add(cover)
  const shaders = [coverFace, backCover]

  // ── State ──
  const createdAt = performance.now()
  let dropStart = Math.max(options.startedAt + motion.timeline.bookMs, createdAt)
  const drop: SpringState = { value: 0, velocity: 0 }
  const open: SpringState = { value: 0, velocity: 0 }
  let dropAtRest = false
  let openAtRest = true
  let opened = false
  let peek = false
  /** When the cover was first opened (ms on the fall's clock); the writing follows it. */
  let firstOpen: number | null = null
  let glassShown = 1
  const pointer = { x: 0, y: 0 }
  const tilted = { x: 0, y: 0 }
  let lastTime = 0
  let lastDraw = 0
  let settled = false
  /** What the page shows now, to repaint only on a change. */
  let painted = ''
  /** A balance change after the entry recounts from the shown figure. */
  let recount: { from: number; at: number } | null = null
  let shownBalance = 0

  function settle() {
    drop.value = 1
    drop.velocity = 0
    open.value = coverTarget()
    open.velocity = 0
    dropAtRest = openAtRest = true
    glassShown = 0
    options.onGlass?.(0)
  }
  /** Where the cover is headed: open, lifted a little under the pointer once landed, or shut. */
  function coverTarget() {
    if (opened) return 1
    return peek && (dropAtRest || reducedMotion) ? motion.open.peekDeg / motion.open.angle : 0
  }
  if (reducedMotion) settle()

  function paint(letters: number, caret: boolean, balance: number | null) {
    const signature = `${content.nickname}|${letters}|${caret}|${balance}`
    if (signature === painted) return
    painted = signature
    paintPage(pageCanvas, palette, pageLogo, { nickname: content.nickname, letters, caret, balance })
    pageTexture.needsUpdate = true
  }

  /** Frames the book `openness` (0 shut → 1 open) of the way between the closed and the open view. */
  function frameCamera(openness: number) {
    const k = Math.min(1, Math.max(0, openness))
    const lerp = (a: number, b: number) => a + (b - a) * k
    const view = {
      width: lerp(VIEW_CLOSED.width, VIEW_OPEN.width),
      height: lerp(VIEW_CLOSED.height, VIEW_OPEN.height),
      centerY: lerp(VIEW_CLOSED.centerY, VIEW_OPEN.centerY),
    }
    const tan = Math.tan((camera.fov * Math.PI) / 360)
    const distance = Math.max(view.height / 2 / tan, view.width / 2 / (tan * camera.aspect))
    camera.position.set(0, view.centerY, distance)
    camera.lookAt(0, view.centerY, 0)
  }

  function resize() {
    const width = Math.max(1, host.clientWidth)
    const height = Math.max(1, host.clientHeight)
    renderer.setPixelRatio(renderPixelRatio(MAX_DPR))
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    request(true)
  }

  /** One step of the entry; returns true while anything still moves. */
  function render(now: number) {
    if (disposed || contextLost) return false
    const dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 1 / 60
    lastTime = now
    const elapsed = now - dropStart
    const letters = nicknameLetters(content.nickname).length
    const schedule = firstOpen === null ? null : bankbookSchedule(motion, letters, firstOpen)
    let moving = false

    if (!reducedMotion) {
      if (elapsed >= 0 && !dropAtRest) {
        dropAtRest = stepSpring(drop, 1, motion.dropSpring.stiffness, motion.dropSpring.damping, dt)
        moving = true
      }
      if (elapsed < 0) moving = true
      // The glass clears with the fall and never fogs again on a bounce.
      const glass = dropAtRest ? 0 : Math.min(glassShown, glassLeft(drop.value))
      if (glass !== glassShown) {
        glassShown = glass
        options.onGlass?.(glass)
      }
      // (A hover that began during the fall lifts the cover once it lands: the target moved without a call.)
      if (!openAtRest || open.value !== coverTarget()) {
        openAtRest = stepSpring(open, coverTarget(), motion.open.stiffness, motion.open.damping, dt)
        moving = true
      }
    } else open.value = coverTarget()

    // Pose: the fall from above with its extra turn, then the landing pose plus the pointer tilt.
    const rest = 1 - drop.value
    const landed = dropAtRest || reducedMotion
    const targetX = landed && !reducedMotion ? -pointer.y * toRadians(motion.parallax.maxDeg) : 0
    const targetY = landed && !reducedMotion ? pointer.x * toRadians(motion.parallax.maxDeg) : 0
    const follow = 1 - Math.exp(-motion.parallax.follow * dt)
    tilted.x += (targetX - tilted.x) * follow
    tilted.y += (targetY - tilted.y) * follow
    if (Math.abs(targetX - tilted.x) < 1e-4 && Math.abs(targetY - tilted.y) < 1e-4) {
      tilted.x = targetX
      tilted.y = targetY
    } else moving = true
    root.visible = reducedMotion || elapsed >= 0
    root.position.y = motion.drop.rise * rest
    root.rotation.set(
      toRadians(motion.landing.xDeg + motion.drop.fromXDeg * rest) + tilted.x,
      toRadians(motion.landing.yDeg + motion.drop.fromYDeg * rest) + tilted.y,
      toRadians(motion.landing.zDeg + motion.drop.fromZDeg * rest),
    )
    hinge.rotation.x = -toRadians(motion.open.angle) * open.value
    frameCamera(open.value)

    // The page: letters, then the count-up (all at once under reduced motion).
    const all = nicknameLetters(content.nickname).length
    if (reducedMotion) {
      shownBalance = content.balance
      paint(all, false, content.balance)
    } else if (!schedule) {
      // Not opened yet: the page under the cover is still blank.
      paint(0, false, null)
    } else {
      const shown = lettersShown(elapsed, schedule.typeStart, motion.type.charMs, all)
      const caret = elapsed >= schedule.typeStart && elapsed < schedule.typeEnd + motion.type.charMs
      let balance: number | null = null
      if (recount) {
        balance = countedBalance(now - recount.at, 0, RECOUNT_MS, content.balance, recount.from)
        if (now - recount.at >= RECOUNT_MS) recount = null
      } else if (elapsed >= schedule.countStart) {
        balance = countedBalance(elapsed, schedule.countStart, motion.count.durationMs, content.balance)
      } else if (elapsed >= schedule.typeEnd) balance = 0
      if (balance !== null) shownBalance = balance
      paint(shown, caret, balance)
      if (elapsed < schedule.countEnd || recount) moving = true
    }

    const time = reducedMotion ? 0 : ((now - createdAt) / 1000) * motion.shader.speed
    for (const shader of shaders) shader.uniforms.uTime!.value = time
    renderer.render(scene, camera)
    lastDraw = now
    if (firstFrame) {
      firstFrame = false
      options.onFirstFrame?.()
    }
    return moving
  }

  function frame() {
    raf = 0
    const now = performance.now()
    // Settled: the gradient alone drifts, so every other frame is enough.
    if (settled && now - lastDraw < IDLE_FRAME_MS) {
      request()
      return
    }
    settled = !render(now)
    request()
  }

  /** Next frame; `once` draws one even under reduced motion (a resize, new content). */
  function request(once = false) {
    if (raf || disposed || contextLost) return
    if (!running && !once) return
    if (reducedMotion && !once) return
    raf = requestAnimationFrame(frame)
  }

  function stop() {
    if (raf) cancelAnimationFrame(raf)
    raf = 0
    lastTime = 0
  }

  const onPointerMove = (event: PointerEvent) => {
    if (reducedMotion) return
    const box = pointerTarget.getBoundingClientRect()
    pointer.x = Math.max(-1, Math.min(1, ((event.clientX - box.left) / box.width) * 2 - 1))
    pointer.y = Math.max(-1, Math.min(1, ((event.clientY - box.top) / box.height) * 2 - 1))
    request()
  }
  const onPointerLeave = () => {
    pointer.x = 0
    pointer.y = 0
    request()
  }
  pointerTarget.addEventListener('pointermove', onPointerMove)
  pointerTarget.addEventListener('pointerleave', onPointerLeave)

  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(host)

  const onContextLost = (event: Event) => {
    event.preventDefault()
    contextLost = true
    stop()
    options.onContextFailure?.()
  }
  canvas.addEventListener('webglcontextlost', onContextLost)

  paint(0, false, null)
  renderer.compile(scene, camera)
  // The compile can take a while: the fall starts from the first drawn frame at the earliest.
  dropStart = Math.max(dropStart, performance.now())
  resize()

  return {
    setContent(next) {
      const balanceChanged = next.balance !== content.balance
      const entryDone = firstOpen !== null
        && performance.now() - dropStart >= bankbookSchedule(motion, nicknameLetters(content.nickname).length, firstOpen).countEnd
      content = { ...next }
      if (balanceChanged && entryDone && !reducedMotion) recount = { from: shownBalance, at: performance.now() }
      request(true)
    },
    setOpen(value) {
      if (value === opened) return
      opened = value
      if (value && firstOpen === null) firstOpen = Math.max(0, performance.now() - dropStart)
      openAtRest = false
      settled = false
      request(true)
    },
    setPeek(value) {
      if (value === peek) return
      peek = value
      openAtRest = false
      settled = false
      request(true)
    },
    setReducedMotion(value) {
      reducedMotion = value
      if (value) {
        pointer.x = pointer.y = 0
        tilted.x = tilted.y = 0
        stop()
        settle()
      }
      request(true)
    },
    setRunning(value) {
      running = value
      if (value) request()
      else stop()
    },
    stats() {
      renderer.render(scene, camera)
      return { triangles: renderer.info.render.triangles, calls: renderer.info.render.calls, dpr: renderer.getPixelRatio(), animating: raf !== 0 }
    },
    dispose() {
      disposed = true
      stop()
      resizeObserver.disconnect()
      pointerTarget.removeEventListener('pointermove', onPointerMove)
      pointerTarget.removeEventListener('pointerleave', onPointerLeave)
      canvas.removeEventListener('webglcontextlost', onContextLost)
      for (const geometry of geometries) geometry.dispose()
      for (const material of materials) material.dispose()
      for (const texture of textures) texture.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    },
  }
}
