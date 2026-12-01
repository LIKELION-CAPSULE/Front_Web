import { HANDWRITING_FAMILY, handwritingShownText, type HandwritingId } from './handwriting.ts'

/**
 * Each handwriting font is its own stylesheet (about 90 unicode-range slices): it is imported on first use, so a
 * screen without a mate's words never carries it, and the browser then fetches only the slices the line touches.
 */
const stylesheets: Readonly<Record<HandwritingId, () => Promise<unknown>>> = {
  'nanum-pen': () => import('@/styles/fonts/hand-nanum-pen.css'),
  'nanum-brush': () => import('@/styles/fonts/hand-nanum-brush.css'),
}

/** Longest the line waits for its font: past it the line stays in the normal font instead of showing late. */
const FONT_WAIT_MS = 1500
const sheets = new Map<HandwritingId, Promise<void>>()

/**
 * Loads the font's stylesheet and the slices `text` needs, as drawn (the stand-ins for characters the font lacks count
 * too). Resolves true when the font is ready to draw the line, false when it could not load in time (offline, blocked): the caller keeps the normal font.
 */
export function loadHandwriting(id: HandwritingId, text: string): Promise<boolean> {
  let sheet = sheets.get(id)
  if (!sheet) {
    sheet = stylesheets[id]().then(() => undefined)
    sheets.set(id, sheet)
    sheet.catch(() => sheets.delete(id))
  }
  const loaded = sheet
    .then(() => document.fonts.load(`24px "${HANDWRITING_FAMILY[id]}"`, handwritingShownText(text, id)))
    .then((faces) => faces.length > 0)
    .catch(() => false)
  const late = new Promise<boolean>((resolve) => window.setTimeout(() => resolve(false), FONT_WAIT_MS))
  return Promise.race([loaded, late])
}
