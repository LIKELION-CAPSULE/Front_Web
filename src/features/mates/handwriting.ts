/**
 * The mate's handwriting (user decision 2026-12-01): a mate's own words — the closing line on the connection record,
 * the line over 내 기록 and the card's line — are drawn in that mate's handwriting font; everything else stays
 * Pretendard. Dependency-free for unit tests (the fonts themselves load in handwriting-fonts.ts).
 */
export type HandwritingId = 'nanum-pen' | 'nanum-brush'

/** The `@font-face` family each handwriting id is declared as (src/styles/fonts/hand-*.css). */
export const HANDWRITING_FAMILY: Readonly<Record<HandwritingId, string>> = {
  'nanum-pen': 'Capsule Hand Nanum Pen',
  'nanum-brush': 'Capsule Hand Nanum Brush',
}

/**
 * What is drawn in place of a character the font does not have (checked against every slice's cmap with fontTools,
 * 2026-12-01). Display only: the text itself (copy, screen readers, the data) keeps the original character — HandText
 * draws the stand-in from CSS. Anything not listed here is left to the fallback font.
 * The middle dot 「·」 (U+00B7) is missing too; its stand-in is the Hangul 「ㆍ」 (U+318D, one slice of each font), a dot
 * at mid-height like the real one. Every stand-in must exist in the font: `handwritingShownText` lists them so the
 * loader fetches their slices too.
 */
const STAND_INS: Readonly<Record<HandwritingId, Readonly<Record<string, string>>>> = {
  // Nanum Pen Script and Nanum Brush Script have no 「 」 … · —.
  'nanum-pen': { '…': '...', '「': '“', '」': '”', '—': '-', '·': 'ㆍ' },
  'nanum-brush': { '…': '...', '「': '“', '」': '”', '—': '-', '·': 'ㆍ' },
}

export type HandwritingSegment = string | { original: string; shown: string }

/** The text cut into plain runs and the single characters that are drawn as something else. */
export function handwritingSegments(text: string, id: HandwritingId): HandwritingSegment[] {
  const standIns = STAND_INS[id]
  const segments: HandwritingSegment[] = []
  let run = ''
  for (const character of text) {
    const shown = standIns[character]
    if (shown === undefined) { run += character; continue }
    if (run) { segments.push(run); run = '' }
    segments.push({ original: character, shown })
  }
  if (run) segments.push(run)
  return segments
}

/** What is drawn for `text`: the stand-ins in place of the characters the font lacks (what the font has to load slices for). */
export function handwritingShownText(text: string, id: HandwritingId): string {
  return handwritingSegments(text, id).map((segment) => (typeof segment === 'string' ? segment : segment.shown)).join('')
}

/** Whether a stored/served value is a known handwriting id (a typo or a retired font draws nothing special). */
export function isHandwritingId(value: unknown): value is HandwritingId {
  return typeof value === 'string' && Object.hasOwn(HANDWRITING_FAMILY, value)
}
