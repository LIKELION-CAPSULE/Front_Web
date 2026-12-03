/**
 * The PIP window's layout (2026-12-03, user decision): the stage — the call's background and her — fills the whole
 * window, the head lies over its top and her line, 누르고 말하기 and the chat box over its bottom. Her face must never be
 * covered, so she is framed (moved and zoomed) to stand between the two, and a window too small for that gives up UI step
 * by step (`PIP_OVERLAY_STEPS`). Her framing depends on the window only: her line opening never moves her (user decision
 * 2026-12-03); it opens as far as her face allows and scrolls the rest. Pure: ConnectionPip measures, these decide.
 */

/**
 * Her face on the card still (4 : 3; the live model is framed on the same box, aliving-view.ts `computeCallView`), as
 * shares of the box: measured 2026-12-03 on `chaerin-v2-card.webp` (1600 × 1200) — brows 0.38, eyes 0.446, mouth 0.575,
 * chin 0.65 of its height; cheeks 0.38 → 0.62 of its width.
 */
export const MATE_STILL_FACE = { brow: 0.38, eyes: 0.446, mouth: 0.575, chin: 0.65, left: 0.38, right: 0.62 } as const

/** The part no UI may ever cover: brows to just under her mouth (eyes and mouth with a margin), cheek to cheek. */
export const PIP_FACE_CLEAR = { top: MATE_STILL_FACE.brow, bottom: 0.6, left: MATE_STILL_FACE.left, right: MATE_STILL_FACE.right } as const

/** The still box is 4 : 3. */
export const PIP_STILL_RATIO = 4 / 3
/**
 * Her size by default: the box 111.9% of the free band's height (the band between the head and the bottom UI) — the
 * size the earlier split layout showed her at (its stage was that band; eyes at 38%).
 */
export const PIP_HOME_ZOOM = 1.119
/** …and at least this share of the window's height (a small window's band is thin: she would come out tiny). */
export const PIP_MIN_ZOOM = 0.65
/** No closer than this (box height ÷ window height): a face filling the window reads as a mistake. */
export const PIP_MAX_ZOOM = 2.4
/** Room kept between her face and the UI over it (px). */
export const PIP_FACE_GAP = 4
/** Her line's name tag stands this far over its box. */
const TAG = 14

/**
 * Air under her chin (2026-12-03 feedback: her face sat right on her line): at least 20% of the free band between her
 * chin and her line's name tag (32–56px; ~72px in the default window with `PIP_FLOOR_SHARE`); her long line opens up to
 * 12px under her chin (it rose to just under her mouth before), so the air beyond that is the room it opens into — 32px
 * leaves at least one more line (23px) of it.
 */
export const PIP_CHIN_AIR = { share: 0.2, min: 32, max: 56, open: 12 } as const
/**
 * Her box reaches a quarter of the way down the bottom UI (its faded lower edge lies behind her line's box). 0.25 over
 * 0.5 (2026-12-03): in the default window she comes out about the split layout's size (box 305px, not 364) with her eyes
 * about where they were (184px, was 191) and ~72px under her chin instead of 56.
 */
export const PIP_FLOOR_SHARE = 0.25

/**
 * What a window too small for her face and the overlaid UI gives up, in order (`pipOverlayUi`): 1 the head made small
 * (the relation line and EP tag go), 2 the 친밀도 card goes, 3 the chat box waits behind the dock's 「채팅」 button, 4 her
 * line shows one line, 5 the bottom UI goes (her face and the head with the way back only: Chrome lets the window shrink
 * to 240 × 50, where nothing else fits; under ~180px tall needs it).
 */
export const PIP_OVERLAY_STEPS = ['compact-head', 'no-affinity', 'chat-button', 'one-line', 'no-panel'] as const
/**
 * A window where her chin gets no air (her face fits only down to under her mouth) also takes steps 1–2 — the small
 * head and no 친밀도 card — before settling for that: the air under her chin is where her long line opens into.
 */
export const PIP_AIR_STEPS = 2

/** What the window shows at a step. */
export function pipOverlayUi(step: number) {
  return {
    head: step >= 1 ? 'compact' as const : undefined,
    card: step >= 2 ? 'hidden' as const : undefined,
    chatButton: step >= 3,
    lines: step >= 4 ? 1 as const : undefined,
    panel: step >= 5 ? 'hidden' as const : undefined,
  }
}

export type PipRect = { top: number; bottom: number; left: number; right: number }
/** The still box in the window (px). */
export type PipFraming = { top: number; left: number; width: number; height: number }

export function pipFaceRect(framing: PipFraming, bottom: number = PIP_FACE_CLEAR.bottom): PipRect {
  return {
    top: framing.top + framing.height * PIP_FACE_CLEAR.top,
    bottom: framing.top + framing.height * bottom,
    left: framing.left + framing.width * PIP_FACE_CLEAR.left,
    right: framing.left + framing.width * PIP_FACE_CLEAR.right,
  }
}

export function pipRectsOverlap(a: PipRect, b: PipRect) {
  return a.top < b.bottom && b.top < a.bottom && a.left < b.right && b.left < a.right
}

/**
 * Where her still box goes so her face (brows to `clearBottom` of the box: 0.6 under her mouth, 0.65 her chin) lies in
 * the `free` band and clear of every `blocks` rect (the 친밀도 card): `home` tall if that fits (centred on the band, the
 * box reaching `floor`; its lower edge fades out there), else as close as needed. `fits` false: no framing keeps her face
 * clear; the framing returned then is the nearest (her face at the band's top).
 */
export function pipOverlayFraming({ height, floor = height, free, blocks = [], home, clearBottom = PIP_FACE_CLEAR.bottom }: {
  /** The window's height (how close she may come: `PIP_MAX_ZOOM`). */
  height: number
  /** How low the box must reach (default the window's floor). */
  floor?: number
  free: PipRect
  blocks?: readonly PipRect[]
  /** Her preferred box height (default `PIP_HOME_ZOOM` of the band). */
  home?: number
  clearBottom?: number
}): { framing: PipFraming; fits: boolean } {
  let top = free.top + PIP_FACE_GAP
  const bottom = free.bottom - PIP_FACE_GAP
  const centre = (free.left + free.right) / 2
  const faceWidth = (PIP_FACE_CLEAR.right - PIP_FACE_CLEAR.left) * PIP_STILL_RATIO
  const widthCap = (free.right - free.left - 2 * PIP_FACE_GAP) / faceWidth
  const preferred = home ?? PIP_HOME_ZOOM * Math.max(0, free.bottom - free.top)
  let result = place(top)
  // A block (the 친밀도 card) over her face: the band starts under it.
  for (let i = 0; i < blocks.length && result.fits; i++) {
    const face = pipFaceRect(result.framing, clearBottom)
    const over = blocks.filter(block => pipRectsOverlap(face, block))
    if (!over.length) break
    top = Math.max(top, ...over.map(block => block.bottom + PIP_FACE_GAP))
    result = place(top)
  }
  return result

  function place(bandTop: number) {
    const span = clearBottom - PIP_FACE_CLEAR.top
    // The box down to the floor (top + h ≥ floor) with her face over `bottom`: h ≥ (floor − bottom) ÷ (1 − clearBottom).
    const least = Math.max(0, (floor - bottom) / (1 - clearBottom))
    // Her brows under `bandTop` and face over `bottom`: h ≤ (bottom − bandTop) ÷ span; and her cheeks inside the band.
    const most = Math.min((bottom - bandTop) / span, widthCap, height * PIP_MAX_ZOOM)
    const fits = least <= most && most > 0
    const boxHeight = fits ? Math.min(Math.max(preferred, least), most) : Math.max(1, Math.min(preferred, most))
    // As high as the floor allows, not over the band's top.
    const boxTop = fits ? Math.max(floor - boxHeight, bandTop - boxHeight * PIP_FACE_CLEAR.top) : bandTop - boxHeight * PIP_FACE_CLEAR.top
    const boxWidth = boxHeight * PIP_STILL_RATIO
    return {
      framing: { top: boxTop, left: centre - boxWidth / 2, width: boxWidth, height: boxHeight },
      fits: fits && boxTop <= bottom - boxHeight * clearBottom + 0.5,
    }
  }
}

export type PipOverlayPlace = {
  framing: PipFraming
  fits: boolean
  /** The face's lowest clear line, as a share of the box: her chin (0.65, with air under it) or under her mouth (0.6). */
  clearBottom: number
}

/**
 * The framing for a measured window (never for her line's state). Stacked (the panel under her; `free.bottom` the top of
 * her line's box, name tag included): her chin with `PIP_CHIN_AIR` under it, her box down a quarter into the bottom UI;
 * else (a small window) only her eyes and mouth clear. Wide (the panel beside her): her box on the window's floor.
 */
export function pipOverlayPlace({ height, free, blocks = [], wide }: {
  height: number
  free: PipRect
  blocks?: readonly PipRect[]
  wide: boolean
}): PipOverlayPlace {
  const home = Math.max(PIP_HOME_ZOOM * Math.max(0, free.bottom - free.top), PIP_MIN_ZOOM * height)
  const chin = MATE_STILL_FACE.chin
  if (wide) return { ...pipOverlayFraming({ height, free, blocks, home, clearBottom: chin }), clearBottom: chin }
  const base = free.bottom
  const floor = base + (height - base) * PIP_FLOOR_SHARE
  const air = Math.min(PIP_CHIN_AIR.max, Math.max(PIP_CHIN_AIR.min, (base - free.top) * PIP_CHIN_AIR.share))
  const airy = pipOverlayFraming({ height, floor, free: { ...free, bottom: base - air + PIP_FACE_GAP }, blocks, home, clearBottom: chin })
  if (airy.fits) return { ...airy, clearBottom: chin }
  return { ...pipOverlayFraming({ height, floor, free, blocks, home }), clearBottom: PIP_FACE_CLEAR.bottom }
}

/** Whether none of the `ui` rects lies over her face (eyes and mouth) in this framing. */
export function pipFaceClear(framing: PipFraming, ui: readonly PipRect[]) {
  const face = pipFaceRect(framing)
  return ui.every(rect => !pipRectsOverlap(face, rect))
}

/**
 * The highest her line's box may open to (px from the window's top, the box's top edge). Side by side (a wide window) up
 * the panel to under the head; else under her face — her chin with air under it when the framing made room for that,
 * else under her mouth.
 */
export function pipOverlayRevealTop({ wide, faceBottom, headBottom, chin }: { wide: boolean; faceBottom: number; headBottom: number; chin: boolean }) {
  if (wide) return headBottom + 8 + TAG
  return faceBottom + (chin ? PIP_CHIN_AIR.open : PIP_FACE_GAP) + TAG
}
