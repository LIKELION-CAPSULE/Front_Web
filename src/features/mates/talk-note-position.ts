/*
 * 「말 걸기」 note under the titlebar (ConnectionPage): its horizontal centre follows the button that was pressed
 * (user feedback 2026-12-01), pulled inward when that would put it outside the window. Pure geometry; all numbers
 * are screen px (getBoundingClientRect space) — the caller converts to CSS px for `style` (app-zoom.ts).
 */

/** The least space kept between the note and the window's edge. */
export const TALK_NOTE_EDGE = 8

/**
 * The note's centre: the button's own centre, moved inside [edge + width/2, viewport − edge − width/2].
 * A window narrower than the note centres it (it cannot fit; its max-width is the window minus a margin anyway).
 */
export function talkNoteCenter(buttonCenter: number, noteWidth: number, viewportWidth: number, edge = TALK_NOTE_EDGE): number {
  const min = edge + noteWidth / 2
  const max = viewportWidth - edge - noteWidth / 2
  if (max < min) return viewportWidth / 2
  return Math.min(max, Math.max(min, buttonCenter))
}
