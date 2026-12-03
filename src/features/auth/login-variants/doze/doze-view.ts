/**
 * Camera for the "졸던 채린 깨우기" stage (DEV-only login draft): Chaerin sits behind a laptop, so the framing goes a
 * little lower than a bust shot (down to the desk) and the laptop lid hides the torso below the chest.
 * Same projection as the engine (`modelPointToScreen`), so the Live2D canvas, the still renders and the desk props
 * line up at every stage size.
 */
import {
  ALIVING_MODEL_SIZE,
  CHAERIN_V2_LANDMARKS,
  CHAERIN_V2_RENDERS,
  modelPointToScreen,
  type AlivingView,
  type ScreenBox,
} from '../../../mate-render/aliving-view.ts'

/**
 * The /login dialogue dock (wide screens): the call screen's dialogue box across the bottom of the scene, holding her
 * line and the sign-in. The desk front is kept clear of it, so the laptop, the mug and the workbook stand above the box
 * instead of under it. The layout reads these numbers too (LoginVariantLayout sets them as CSS variables), so the box
 * and the framing never drift apart.
 */
export const LOGIN_DOCK = {
  /** Gap under the box, px. */
  bottom: 24,
  /** The box's height without its name tag, px (its min-height; the sign-in column is laid out to fit). */
  height: 184,
  /** Desk top visible between the props' feet and the box's roof, px. */
  clearance: 30,
} as const

export const DOZE_FRAMING = {
  /**
   * Stage height left above the head. Small (2026-12-03 feedback: she had shrunk 12 % for the dialogue box): the zZ and
   * the "she is dozing" bubble sit beside her head, not above it, and the logo line is at the screen's left.
   */
  headMarginRatio: 0.03,
  /**
   * Front of the desk below the laptop, from the bottom of the stage: the dialogue dock (LOGIN_DOCK) and a strip of desk
   * above it. Share of the stage height, clamped in px (both bounds are the dock's reserve: the dock does not scale).
   */
  deskFrontRatio: 0,
  deskFrontMin: LOGIN_DOCK.bottom + LOGIN_DOCK.height + LOGIN_DOCK.clearance,
  deskFrontMax: LOGIN_DOCK.bottom + LOGIN_DOCK.height + LOGIN_DOCK.clearance,
  /** Never zoom in so far that hair / shoulders are clipped on narrow stages. */
  minVisibleModelWidth: 640,
  /** Top edge of the laptop lid and of the desk, in model px. */
  lidTopModelY: 612,
  deskTopModelY: 714,
  /** Lid width in model px (centered on the model). */
  lidModelWidth: 400,
} as const

export interface DozeCamera {
  view: AlivingView
  /** CSS px per model px. */
  k: number
}

/**
 * Half screen (container ≤ 959 px): the dialogue box sits below the stage, not over the desk, so the desk front only
 * needs a sliver and she gets the height back.
 */
export const DOZE_COMPACT_FRAMING = {
  headMarginRatio: 0.06,
  deskFrontRatio: 0.07,
  deskFrontMin: 28,
  deskFrontMax: 48,
  /**
   * Room kept above her head for the "she is dozing" bubble (a phone's stage, 2026-12-03 feedback: on her chest it hid
   * the name tag and tie), px. Kept only while it costs her at most `bubbleRoomMaxShrink` of her size; on a really short
   * stage (390 × 664) she keeps her size and the bubble goes to the corner instead (dozeBubbleAnchor).
   */
  bubbleRoom: 78,
  bubbleRoomMaxShrink: 0.1,
} as const

export function computeDozeCamera(cw: number, ch: number, compact = false): DozeCamera {
  const { headTopY } = CHAERIN_V2_LANDMARKS
  const { minVisibleModelWidth, deskTopModelY } = DOZE_FRAMING
  const { headMarginRatio: m, deskFrontRatio, deskFrontMin, deskFrontMax } = compact ? DOZE_COMPACT_FRAMING : DOZE_FRAMING
  const deskFront = Math.min(deskFrontMax, Math.max(deskFrontMin, ch * deskFrontRatio))
  const span = deskTopModelY - headTopY
  const kWidth = cw / minVisibleModelWidth
  let k = Math.max(0.0001, Math.min((ch - deskFront - m * ch) / span, kWidth))
  if (compact) {
    const { bubbleRoom, bubbleRoomMaxShrink } = DOZE_COMPACT_FRAMING
    const roomy = Math.min((ch - deskFront - Math.max(m * ch, bubbleRoom)) / span, kWidth)
    if (roomy >= k * (1 - bubbleRoomMaxShrink)) k = Math.max(0.0001, roomy)
  }
  // The desk edge stays `deskFront` above the bottom; on narrow stages the extra room goes above the head.
  const cy = deskTopModelY - (ch / 2 - deskFront) / k
  const minStage = Math.max(1, Math.min(cw, ch))
  return { view: { zoom: (k * ALIVING_MODEL_SIZE) / minStage, cx: CHAERIN_V2_LANDMARKS.centerX, cy }, k }
}

/**
 * Where a still render (made with `render.view` on a canvas of `render.size`, see renders.json) lands on a (cw × ch)
 * stage drawn with `view`.
 */
export function computeStillBox(
  render: { size: { width: number; height: number }; view: AlivingView },
  cw: number,
  ch: number,
  view: AlivingView,
): ScreenBox {
  const kRender = (Math.min(render.size.width, render.size.height) / ALIVING_MODEL_SIZE) * render.view.zoom
  const modelLeft = render.view.cx - render.size.width / 2 / kRender
  const modelTop = render.view.cy - render.size.height / 2 / kRender
  const pt = modelPointToScreen(modelLeft, modelTop, cw, ch, view)
  return {
    left: pt.x,
    top: pt.y,
    width: (render.size.width / kRender) * pt.k,
    height: (render.size.height / kRender) * pt.k,
  }
}

/** The doze / yawn / happy stills are all rendered in the hero view (`expressions-bust/expressions.json`). */
export const DOZE_STILL_RENDER = CHAERIN_V2_RENDERS.hero

export interface DozeSceneLayout {
  still: ScreenBox
  /** Eye-line center (gaze origin, glow center). */
  face: { x: number; y: number }
  lid: ScreenBox
  deskTop: number
  /** Tap / click target over the head and upper body. */
  hit: ScreenBox
  /** Where the "z z Z" rise from (right of her head, over the hair). */
  zz: { x: number; y: number }
  /** Top of her head (centre line), for the "she is dozing" bubble when there is no room beside her. */
  head: { x: number; y: number }
  /** Where she is actually drawn, horizontally: the still's box (the live model uses the same projection). */
  mate: { cx: number; width: number }
  k: number
}

export function computeDozeScene(cw: number, ch: number, camera: DozeCamera = computeDozeCamera(cw, ch)): DozeSceneLayout {
  const { view, k } = camera
  const at = (mx: number, my: number) => modelPointToScreen(mx, my, cw, ch, view)
  const { centerX, eyesY } = CHAERIN_V2_LANDMARKS
  const { lidTopModelY, deskTopModelY, lidModelWidth } = DOZE_FRAMING
  const face = at(centerX, eyesY)
  const lidTop = at(centerX - lidModelWidth / 2, lidTopModelY)
  const deskTop = at(centerX, deskTopModelY).y
  const hitTop = at(centerX - 230, 40)
  const hitBottom = at(centerX + 230, lidTopModelY)
  const zz = at(centerX + 150, 250)
  const head = at(centerX, CHAERIN_V2_LANDMARKS.headTopY)
  const still = computeStillBox(DOZE_STILL_RENDER, cw, ch, view)
  return {
    still,
    face: { x: face.x, y: face.y },
    lid: { left: lidTop.x, top: lidTop.y, width: lidModelWidth * k, height: Math.max(0, deskTop - lidTop.y) },
    deskTop,
    hit: { left: hitTop.x, top: hitTop.y, width: hitBottom.x - hitTop.x, height: hitBottom.y - hitTop.y },
    zz: { x: zz.x, y: zz.y },
    head: { x: head.x, y: head.y },
    mate: { cx: still.left + still.width / 2, width: still.width * 0.92 },
    k,
  }
}

/**
 * Where the "she is dozing" bubble goes (stage px): beside her face, right of it under the rising z z Z, with its tail
 * pointing back at her; on a stage too narrow for that (a phone), above her head (tail down); with no room above either
 * (a really short phone stage), in the stage's top right corner over her hair, above her eyes (tail pointing down-left
 * at her), so it never covers her face, name tag or tie. `x` / `y`: right → left middle of the bubble; top → bottom
 * centre; corner → top right.
 */
export interface DozeBubbleAnchor {
  side: 'right' | 'top' | 'corner'
  x: number
  y: number
}

export function dozeBubbleAnchor(scene: DozeSceneLayout, stageWidth: number, bubble = { width: 236, height: 64 }): DozeBubbleAnchor {
  const { face, head, k } = scene
  const right = { x: face.x + 175 * k, y: face.y + 92 * k }
  if (stageWidth - right.x >= bubble.width + 12) return { side: 'right', ...right }
  if (head.y >= bubble.height + 12) return { side: 'top', x: head.x, y: head.y - 10 }
  return { side: 'corner', x: stageWidth - 8, y: 6 }
}

/** True when the pointer is within `radius` px of the face (the "다가옴" wake trigger). */
export function isPointerNearFace(
  pointer: { x: number; y: number },
  face: { x: number; y: number },
  radius: number,
): boolean {
  return Math.hypot(pointer.x - face.x, pointer.y - face.y) <= radius
}

/**
 * CSS transform for the lid symbol (origin: its bottom centre) that makes its sides run parallel to the lid's sides on
 * screen. Under the lid's one-point perspective a small centred square would keep nearly vertical sides (they meet the
 * lid's vanishing point); the request is a smaller copy of the lid's own trapezoid instead.
 *
 * In the lid's flat plane the lid edge sits at `W/2` from the centre and a height `h` above the lid's bottom edge is
 * scaled by `S(h) = P / (P − h·sinθ)` on screen. For the icon edge `a(h)` to stay a constant distance from the lid edge
 * on screen, `a(h)·S(h) − (W/2)·S(h)` must be constant, which makes `a(h)` linear in `h`: the flat icon becomes a
 * trapezoid whose top is `m` times its bottom. That keystone is a 2D projective map (straight edges stay straight, the
 * rounded corners follow), with the height kept: x' = x / (1 + g·y), y' = (y / m) / (1 + g·y), y up = negative.
 */
export function iconKeystone({
  lidWidth,
  iconWidth,
  iconHeight,
  iconBottomFromLidBottom,
  tilt,
  perspective,
}: {
  lidWidth: number
  iconWidth: number
  iconHeight: number
  iconBottomFromLidBottom: number
  tilt: number
  perspective: number
}): { m: number; g: number; transform: string } {
  const sin = Math.sin(tilt)
  const scaleAtBottom = perspective / (perspective - iconBottomFromLidBottom * sin)
  const slope = (lidWidth / 2 - iconWidth / 2) * scaleAtBottom * (sin / perspective)
  const m = 1 + (2 * slope * iconHeight) / iconWidth
  const g = (1 - 1 / m) / iconHeight
  return { m, g, transform: `matrix3d(1, 0, 0, 0, 0, ${1 / m}, 0, ${g}, 0, 0, 1, 0, 0, 0, 0, 1)` }
}
