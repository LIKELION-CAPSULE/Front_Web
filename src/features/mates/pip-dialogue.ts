/**
 * Her line in the PIP window's dialogue box (ConnectionPip, 2026-12-03): while she is still saying it the box keeps its
 * size and follows the newest text; once the line is over the box opens upward over the stage's lower part so the whole
 * line shows, never over her face. Pure: ConnectionPip measures, these decide.
 */

/** Quiet this long (no new text, no 「말하는 중」, no reply on its way) and the line counts as over. */
export const PIP_LINE_SETTLE_MS = 1200

export const PIP_REVEAL = {
  /**
   * The open box covers the stage only below this line (a share of the stage's height from its top), its name tag
   * included: the stage's lower ~36%, under her chin. Measured 2026-12-03 on the PIP window: her chin is at 61% of the
   * stage in the usual framing (eyes at 38%) and at 63% in a tall stage's (eyes at 41%; connection-pip.css), so her eyes
   * and mouth are never covered.
   */
  faceLine: 0.64,
  /** The name tag stands this far over the box's top edge (connection-pip.css `.call-dialogue-name` top: -14px). */
  tag: 14,
  /** The panel's top padding (a wide window: the box opens up to the panel's top). */
  panelPadding: 8,
} as const

/** The same line growing (a reply streaming in), or a new one (the box goes back to its size and to the top). */
export function pipLineContinues(previous: string, next: string) {
  return previous.length > 0 && next.startsWith(previous)
}

/**
 * The highest the open box's top edge may go (page px). `stacked`: the stage over the panel (the usual window) — the box
 * stays under her chin (`faceLine`, name tag included). Side by side (a wide window): the panel's own height, the stage
 * is never covered.
 */
export function pipRevealTop({ stacked, stageTop, stageHeight, panelTop }: {
  stacked: boolean
  stageTop: number
  stageHeight: number
  panelTop: number
}) {
  if (!stacked) return panelTop + PIP_REVEAL.panelPadding + PIP_REVEAL.tag
  return stageTop + stageHeight * PIP_REVEAL.faceLine + PIP_REVEAL.tag
}

/**
 * The open box's text height (px): all of the line when it fits under `top`, else the whole lines that fit (the rest
 * scrolls, its lower edge faded); never smaller than the box's usual lines (`base`).
 */
export function pipRevealTextHeight({ top, boxBottom, chrome, base, content, line }: {
  top: number
  boxBottom: number
  /** The box's height besides its text (padding). */
  chrome: number
  base: number
  /** The whole line's height (the text's scrollHeight). */
  content: number
  /** One line of text (its line-height). */
  line: number
}) {
  const room = Math.floor(boxBottom - top - chrome)
  if (content <= room) return Math.max(base, content)
  if (room <= base || line <= 0) return base
  return base + Math.floor((room - base) / line) * line
}

/**
 * The box's state: `follow` while she is saying the line (usual size, scrolled to the newest text), `open` once it is
 * over and longer than the usual size, else `rest`.
 */
export function pipDialogueMode({ settled, overflows }: { settled: boolean; overflows: boolean }): 'follow' | 'open' | 'rest' {
  if (!settled) return 'follow'
  return overflows ? 'open' : 'rest'
}

/**
 * Whether a line is over, from what changed: a new line or her next reply on its way starts it again; she speaks the
 * same line again (the call screen's box typing its next page) and an open box stays open; else it is over after
 * `PIP_LINE_SETTLE_MS` of quiet (the caller's timer).
 */
export function pipLineSettled({ settled, fresh, waiting, speaking, quiet }: {
  settled: boolean
  /** A new line (not the same one growing). */
  fresh: boolean
  waiting: boolean
  speaking: boolean
  /** The settle time has passed with nothing new. */
  quiet: boolean
}) {
  if (fresh || waiting) return false
  if (settled) return true
  return !speaking && quiet
}

/** How long the PIP window shows what the call screen says about sending (a notice there may stay longer). */
export const PIP_NOTICE_MS = 4000

/**
 * A very small PIP window (the user dragged it smaller than the 「작게」 size's ~306 × 386 page): the chat box waits behind
 * a 「채팅」 button in the dock, so the stage keeps its room for her face. Stacked (stage over the panel) the box would
 * take ~50px of the stage's height, so under 360px tall; side by side (a wide window, connection-pip.css 5 : 4) it sits
 * in the panel's column under the line and the dock, which needs ~300px.
 */
export const PIP_CHAT_COMPACT = { width: 260, stackedHeight: 360, wideHeight: 300 } as const

export function pipChatCompact(width: number, height: number) {
  if (width <= 0 || height <= 0) return false
  if (width < PIP_CHAT_COMPACT.width) return true
  return height < (width / height >= 5 / 4 ? PIP_CHAT_COMPACT.wideHeight : PIP_CHAT_COMPACT.stackedHeight)
}
