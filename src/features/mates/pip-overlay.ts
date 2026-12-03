/**
 * The PIP window's 「overlay」 layout (2026-12-03 prototype, DEV · mock only): the stage — the call's background and her —
 * fills the whole window, the head is laid over its top and her line, 누르고 말하기 and the chat box over its bottom.
 * Her face must still never be covered, so she is framed (moved and zoomed) to stand between the two, and a window too
 * small for that gives up UI step by step (`PIP_OVERLAY_STEPS`). Pure: ConnectionPip measures, these decide.
 */

/**
 * Her face on the card still (4 : 3; the live model is framed on the same box, aliving-view.ts `computeCallView`), as
 * shares of the box: measured 2026-12-03 on `chaerin-v2-card.webp` (1600 × 1200) — brows 0.38, eyes 0.446, mouth 0.575,
 * chin 0.65 of its height; cheeks 0.38 → 0.62 of its width.
 */
export const MATE_STILL_FACE = { brow: 0.38, eyes: 0.446, mouth: 0.575, chin: 0.65, left: 0.38, right: 0.62 } as const

/** The part no UI may cover: brows to just under her mouth (eyes and mouth with a margin), cheek to cheek. */
export const PIP_FACE_CLEAR = { top: MATE_STILL_FACE.brow, bottom: 0.6, left: MATE_STILL_FACE.left, right: MATE_STILL_FACE.right } as const

/** The still box is 4 : 3. */
export const PIP_STILL_RATIO = 4 / 3
/**
 * The usual framing (split layout's): the box 111.9% of the stage's height on its floor, so her eyes sit at 38%. The
 * overlay takes the free band between the head and the bottom UI as that stage (her face the size the split layout
 * shows it), then comes as much closer as her face needs to clear the bottom UI.
 */
export const PIP_HOME_ZOOM = 1.119
/** No closer than this (box height ÷ window height): a face filling the window reads as a mistake. */
export const PIP_MAX_ZOOM = 2.4
/** Room kept between her face and the UI over it (px). */
export const PIP_FACE_GAP = 4

/**
 * What a window too small for her face and the overlaid UI gives up, in order (ConnectionPip `data-overlay-step`):
 * 1 the head made small (the relation line and EP tag go), 2 the 친밀도 card goes, 3 the chat box waits behind the dock's
 * 「채팅」 button, 4 her line shows one line, 5 the bottom UI goes (her face and the head with the way back only: Chrome
 * lets the window shrink to 240 × 50, where nothing else fits; ~180px tall needs it).
 */
export const PIP_OVERLAY_STEPS = ['compact-head', 'no-affinity', 'chat-button', 'one-line', 'no-panel'] as const

export type PipRect = { top: number; bottom: number; left: number; right: number }
/** The still box in the window (px). */
export type PipFraming = { top: number; left: number; width: number; height: number }

export function pipFaceRect(framing: PipFraming, part: { top: number; bottom: number; left: number; right: number } = PIP_FACE_CLEAR): PipRect {
  return {
    top: framing.top + framing.height * part.top,
    bottom: framing.top + framing.height * part.bottom,
    left: framing.left + framing.width * part.left,
    right: framing.left + framing.width * part.right,
  }
}

export function pipRectsOverlap(a: PipRect, b: PipRect) {
  return a.top < b.bottom && b.top < a.bottom && a.left < b.right && b.left < a.right
}

/**
 * Where her still box goes in a window `height` tall so her face (`PIP_FACE_CLEAR`) lies in the `free` band — under
 * the head, over the bottom UI, left of a side panel — and clear of every `blocks` rect (UI laid over the stage, the
 * 친밀도 card). Preferably the usual framing (`PIP_HOME_ZOOM` of the free band's height, centred on the band, the box
 * reaching `floor`: its lower edge fades out there, behind the bottom UI); when that covers her face she comes closer
 * (zoom) and higher, the box still reaching the floor.
 * `fits` false: no framing keeps her face clear (the window gives up a step of UI); the framing returned then is the
 * nearest (her face at the band's top).
 */
export function pipOverlayFraming({ height, floor = height, free, blocks = [] }: {
  /** The window's height (how close she may come: `PIP_MAX_ZOOM`). */
  height: number
  /** How low the box must reach (default the window's floor). */
  floor?: number
  free: PipRect
  blocks?: readonly PipRect[]
}): { framing: PipFraming; fits: boolean } {
  let top = free.top + PIP_FACE_GAP
  const bottom = free.bottom - PIP_FACE_GAP
  const centre = (free.left + free.right) / 2
  const faceWidth = (PIP_FACE_CLEAR.right - PIP_FACE_CLEAR.left) * PIP_STILL_RATIO
  const widthCap = (free.right - free.left - 2 * PIP_FACE_GAP) / faceWidth
  const home = PIP_HOME_ZOOM * Math.max(0, free.bottom - free.top)
  let result = place(top)
  // A block (the 친밀도 card) over her face: the band starts under it.
  for (let i = 0; i < blocks.length && result.fits; i++) {
    const face = pipFaceRect(result.framing)
    const over = blocks.filter(block => pipRectsOverlap(face, block))
    if (!over.length) break
    top = Math.max(top, ...over.map(block => block.bottom + PIP_FACE_GAP))
    result = place(top)
  }
  return result

  function place(bandTop: number) {
    const span = PIP_FACE_CLEAR.bottom - PIP_FACE_CLEAR.top
    // The box down to the floor (top + h ≥ floor) with her mouth over `bottom`: h ≥ (floor − bottom) ÷ (1 − 0.6).
    const least = (floor - bottom) / (1 - PIP_FACE_CLEAR.bottom)
    // Her brows under `bandTop` and mouth over `bottom`: h ≤ (bottom − bandTop) ÷ span; and her cheeks inside the band.
    const most = Math.min((bottom - bandTop) / span, widthCap, height * PIP_MAX_ZOOM)
    const fits = least <= most && most > 0
    const boxHeight = fits ? Math.min(Math.max(home, least), most) : Math.max(1, Math.min(home, most))
    // As high as the floor allows, not over the band's top.
    const boxTop = fits ? Math.max(floor - boxHeight, bandTop - boxHeight * PIP_FACE_CLEAR.top) : bandTop - boxHeight * PIP_FACE_CLEAR.top
    const boxWidth = boxHeight * PIP_STILL_RATIO
    return {
      framing: { top: boxTop, left: centre - boxWidth / 2, width: boxWidth, height: boxHeight },
      fits: fits && boxTop <= bottom - boxHeight * PIP_FACE_CLEAR.bottom + 0.5,
    }
  }
}

/**
 * Stacked (the panel under her): room kept under her mouth for her line to open into — two more lines of the box (23px
 * each) and its name tag — when the window has it.
 */
export const PIP_REVEAL_RESERVE = 2 * 23 + 14 + PIP_FACE_GAP
/** Stacked: her box reaches halfway down the bottom UI (its faded lower edge lies behind her line's box). */
export const PIP_FLOOR_SHARE = 0.5

/**
 * The overlay's framing for a measured window: stacked, her box reaches halfway down the bottom UI and keeps
 * `PIP_REVEAL_RESERVE` under her mouth if it can (else none); wide (the panel beside her), the window's floor.
 */
export function pipOverlayPlace({ height, free, blocks = [], wide }: { height: number; free: PipRect; blocks?: readonly PipRect[]; wide: boolean }) {
  if (wide) return { ...pipOverlayFraming({ height, free, blocks }), reserve: 0 }
  const floor = free.bottom + (height - free.bottom) * PIP_FLOOR_SHARE
  const reserved = pipOverlayFraming({ height, floor, free: { ...free, bottom: free.bottom - PIP_REVEAL_RESERVE }, blocks })
  if (reserved.fits) return { ...reserved, reserve: PIP_REVEAL_RESERVE }
  return { ...pipOverlayFraming({ height, floor, free, blocks }), reserve: 0 }
}

/** Whether none of the `ui` rects lies over her face (eyes and mouth) in this framing. */
export function pipFaceClear(framing: PipFraming, ui: readonly PipRect[]) {
  const face = pipFaceRect(framing)
  return ui.every(rect => !pipRectsOverlap(face, rect))
}

/**
 * Overlay: the highest her line's box may open to (px from the window's top). Side by side (a wide window) up the panel
 * to under the head; else down from her face only (the face rect's bottom, name tag included).
 */
export function pipOverlayRevealTop({ wide, faceBottom, headBottom }: { wide: boolean; faceBottom: number; headBottom: number }) {
  return wide ? headBottom + 8 + 14 : faceBottom + PIP_FACE_GAP + 14
}

/**
 * Which layout the PIP window uses: `split` (the stage between a head and a panel) unless the development build asks for
 * the overlay prototype — `?pipLayout=overlay` on the page or `localStorage['capsule:pip-layout'] = 'overlay'`.
 */
export type PipLayout = 'split' | 'overlay'
export const PIP_LAYOUT_KEY = 'capsule:pip-layout'

export function pipLayoutChoice({ dev, search, stored }: { dev: boolean; search: string; stored: string | null }): PipLayout {
  if (!dev) return 'split'
  const asked = new URLSearchParams(search).get('pipLayout') ?? stored
  return asked === 'overlay' ? 'overlay' : 'split'
}
