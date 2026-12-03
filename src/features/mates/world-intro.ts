/**
 * 세계관 도입 나레이션 (PM 기획 2026-12-03, 사용자 결정): the first connection with a mate in a scene opens on a black
 * screen where the scene's narration types in, paragraph by paragraph, before her first words — silent, like an ending
 * credit. Holding the space bar plays it twice as fast while held; nothing else skips it.
 *
 * The text is the server's: 16 `intro: { text } | null` (requested 2026-12-03, the name provisional), sent only on the
 * first connection of this mate in this scene; paragraphs are split by a blank line (`\n\n`). 17 never sends it.
 *
 * This module holds the parts that are not React: reading the field, and the timeline (`advanceIntro`), a pure step
 * function the component drives frame by frame. Dependency-free so the unit tests import it directly.
 */

export type WorldIntro = { paragraphs: string[] }

/**
 * 16 `intro` → the narration, or null: absent, not an object, `text` not a string, or nothing but blank lines (an older
 * server, or a wrong shape: no narration then, never an error).
 */
export function parseWorldIntro(raw: unknown): WorldIntro | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const text = (raw as { text?: unknown }).text
  if (typeof text !== 'string') return null
  const paragraphs = text.replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/).map(part => part.replace(/\s+/g, ' ').trim()).filter(Boolean)
  return paragraphs.length ? { paragraphs } : null
}

/** The pace at 1×, in ms. Space held: everything (letters, pauses, the last hold) runs at `FAST_SPEED`×. */
export const INTRO_PACE = {
  /** One letter. */
  letter: 46,
  /** Extra after a sentence end (. ? ! …) and after a comma, in letters. */
  sentenceStop: 7,
  commaStop: 3,
  /** Between two paragraphs. */
  paragraphGap: 1100,
  /** Reduced motion: a paragraph shows whole and stays this long per letter (at least `readMin`). */
  readLetter: 55,
  readMin: 2200,
  /** After the last paragraph, before the screen fades to the call. */
  hold: 2200,
} as const

export const FAST_SPEED = 2

/** Where the narration is: the paragraph being typed and how many of its letters show. */
export type IntroState = {
  paragraph: number
  /** Letters of `paragraph` shown (code points). */
  shown: number
  /** Time already spent towards the next letter / the end of the pause. */
  carry: number
  phase: 'typing' | 'gap' | 'hold' | 'done'
}

export const INTRO_START: IntroState = { paragraph: 0, shown: 0, carry: 0, phase: 'typing' }

const letters = (text: string) => Array.from(text)

/** How long the letter at `index` of `chars` takes (a stop after it counts towards it). */
function letterCost(chars: readonly string[], index: number) {
  const char = chars[index] ?? ''
  const next = chars[index + 1]
  // A stop only where the sentence ends (not inside 「…」 runs or before a closing quote).
  const stop = /[.?!…]/.test(char) && (next === undefined || next === ' ') ? INTRO_PACE.sentenceStop
    : char === ',' && next === ' ' ? INTRO_PACE.commaStop : 0
  return INTRO_PACE.letter * (1 + stop)
}

/** Reduced motion: how long a whole paragraph stays before the next one fades in. */
export const readingTime = (paragraph: string) => Math.max(INTRO_PACE.readMin, letters(paragraph).length * INTRO_PACE.readLetter)

/**
 * The narration `elapsed` ms later (real time; `fast`: the space bar is held, so it counts `FAST_SPEED` times). With
 * `reduced` (prefers-reduced-motion) a paragraph shows whole at once and stays for its reading time instead of typing.
 * Pure: the same input always gives the same state.
 */
export function advanceIntro(state: IntroState, intro: WorldIntro, elapsed: number, { fast = false, reduced = false }: { fast?: boolean; reduced?: boolean } = {}): IntroState {
  if (state.phase === 'done' || !(elapsed > 0)) return state
  let { paragraph, shown, phase } = state
  let budget = state.carry + elapsed * (fast ? FAST_SPEED : 1)
  const last = intro.paragraphs.length - 1
  for (;;) {
    const text = intro.paragraphs[paragraph] ?? ''
    const chars = letters(text)
    if (phase === 'typing') {
      if (reduced) { shown = chars.length; phase = 'gap'; continue }
      while (shown < chars.length) {
        const cost = letterCost(chars, shown)
        if (budget < cost) return { paragraph, shown, carry: budget, phase }
        budget -= cost
        shown++
      }
      phase = paragraph >= last ? 'hold' : 'gap'
      continue
    }
    const wait = phase === 'hold' ? INTRO_PACE.hold : reduced ? readingTime(text) : INTRO_PACE.paragraphGap
    if (budget < wait) return { paragraph, shown, carry: budget, phase }
    budget -= wait
    if (phase === 'hold' || paragraph >= last) {
      if (phase === 'gap' && reduced) { phase = 'hold'; continue }
      return { paragraph, shown, carry: 0, phase: 'done' }
    }
    paragraph++
    shown = 0
    phase = 'typing'
  }
}

/** The whole narration at 1× (letters, pauses and the last hold), for a test or a log. */
export function introDuration(intro: WorldIntro, reduced = false): number {
  let total = 0
  intro.paragraphs.forEach((text, index) => {
    if (reduced) { total += readingTime(text); return }
    const chars = letters(text)
    for (let at = 0; at < chars.length; at++) total += letterCost(chars, at)
    if (index < intro.paragraphs.length - 1) total += INTRO_PACE.paragraphGap
  })
  return total + INTRO_PACE.hold
}

/** The space bar counts only when the user is not typing (an input, a text area, an editable element). */
export function introKeyCounts(target: EventTarget | null): boolean {
  const element = target as { tagName?: unknown; isContentEditable?: unknown } | null
  if (!element || typeof element !== 'object') return true
  if (element.isContentEditable === true) return false
  return !(typeof element.tagName === 'string' && ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName))
}

export const WORLD_INTRO_COPY = {
  label: '세계관 이야기',
  hint: '스페이스바를 누르고 있으면 빠르게',
  fast: '빠르게 보는 중',
} as const

/** Connections whose narration already played in this tab (a remount or a 17 resume never plays it again). */
const played = new Set<string>()
export const introPlayed = (connectionId: string) => played.has(connectionId)
export const markIntroPlayed = (connectionId: string) => { played.add(connectionId) }
