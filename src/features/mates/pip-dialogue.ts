/**
 * Her line in the PIP window's dialogue box (ConnectionPip, 2026-12-03): while she is still saying it the box keeps its
 * size and follows the newest text; once the line is over the box opens upward over the stage's lower part so the whole
 * line shows, never over her face. Pure: ConnectionPip measures, these decide.
 */

/** Quiet this long (no new text, no 「말하는 중」, no reply on its way) and the line counts as over. */
export const PIP_LINE_SETTLE_MS = 1200

/** The same line growing (a reply streaming in), or a new one (the box goes back to its size and to the top). */
export function pipLineContinues(previous: string, next: string) {
  return previous.length > 0 && next.startsWith(previous)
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
