/**
 * 캡슐 크레딧 통장 (내 크레딧의 잔액 카드 옆 3D 그림) motion: every number of the entry in one object, so it can be
 * tuned in one place (and live, in development, with the bankbook tuner). Pure: no three.js, no DOM.
 *
 * The entry, from the page's first draw:
 *   0 ms      the glow behind the art fades in
 *   cardMs    the balance card rises in
 *   bookMs    the bankbook falls in from above, turning on all three axes, and lands closed with a spring
 * Then it waits: hovering lifts the cover a little (`open.peekDeg`); a click swings the cover open on its top edge,
 * the nickname is written letter by letter and the balance counts up (the writing only the first time; another click
 * closes it). After landing the book tilts with the pointer (up to `parallax.maxDeg`).
 */
export type BankbookMotion = {
  timeline: {
    /** The balance card rises in. */
    cardMs: number
    /** The bankbook starts falling in. */
    bookMs: number
  }
  /** Where the fall starts: the turn on each axis (degrees, added to the landing pose) and the height above it. */
  drop: { fromXDeg: number; fromYDeg: number; fromZDeg: number; rise: number }
  /** The pose it lands in (degrees). x < 0 leans the top away, y < 0 turns the right side away, z tilts it. */
  landing: { xDeg: number; yDeg: number; zDeg: number }
  /** The fall's spring (mass 1). Lower damping, more bounce. */
  dropSpring: { stiffness: number; damping: number }
  /** The cover's spring, how far it opens (180° = flat, more leans it back) and how far a hover lifts it. */
  open: { angle: number; peekDeg: number; stiffness: number; damping: number }
  /** The nickname: one letter every `charMs`, starting `afterOpenMs` after the first click. */
  type: { afterOpenMs: number; charMs: number }
  /** The balance count-up, `delayMs` after the last letter. */
  count: { delayMs: number; durationMs: number }
  /** The frosted glass over the art while the book falls: its blur at the start (it clears as the book lands). */
  glass: { blurPx: number }
  /** Pointer tilt after landing: the most it turns, and how fast it follows (1/s). */
  parallax: { maxDeg: number; follow: number }
  /** The cover gradient's drift speed. */
  shader: { speed: number }
}

export const BANKBOOK_MOTION: BankbookMotion = {
  timeline: { cardMs: 120, bookMs: 250 },
  drop: { fromXDeg: -55, fromYDeg: 70, fromZDeg: -28, rise: 2.4 },
  landing: { xDeg: -20, yDeg: -16, zDeg: 6 },
  dropSpring: { stiffness: 150, damping: 15 },
  open: { angle: 160, peekDeg: 9, stiffness: 70, damping: 13 },
  type: { afterOpenMs: 380, charMs: 90 },
  count: { delayMs: 160, durationMs: 900 },
  glass: { blurPx: 14 },
  parallax: { maxDeg: 6, follow: 6 },
  shader: { speed: 0.05 },
}

export const cloneMotion = (motion: BankbookMotion): BankbookMotion => structuredClone(motion)

export type SpringState = { value: number; velocity: number }

const SPRING_STEP = 1 / 240

/**
 * Moves a spring (mass 1) toward `target` over `dt` seconds, in small fixed steps so a long frame stays stable.
 * Returns true once it is at rest there (within a hair, then snapped).
 */
export function stepSpring(state: SpringState, target: number, stiffness: number, damping: number, dt: number): boolean {
  let left = Math.max(0, dt)
  while (left > 0) {
    const step = Math.min(SPRING_STEP, left)
    const force = -stiffness * (state.value - target) - damping * state.velocity
    state.velocity += force * step
    state.value += state.velocity * step
    left -= step
  }
  if (Math.abs(state.value - target) < 1e-4 && Math.abs(state.velocity) < 1e-3) {
    state.value = target
    state.velocity = 0
    return true
  }
  return false
}

/** The letters of a nickname as written one by one (a Hangul syllable or an emoji is one). */
export const nicknameLetters = (nickname: string): string[] => Array.from(nickname.trim())

/**
 * The writing's moments (ms, on the same clock as `open`, the first click): the first letter, the last letter, the
 * count-up's start and end. A nickname of n letters takes n − 1 steps after the first.
 */
export function bankbookSchedule(motion: BankbookMotion, letters: number, open: number) {
  const typeStart = open + motion.type.afterOpenMs
  const typeEnd = letters > 0 ? typeStart + (letters - 1) * motion.type.charMs : typeStart
  const countStart = typeEnd + motion.count.delayMs
  return { open, typeStart, typeEnd, countStart, countEnd: countStart + motion.count.durationMs }
}

/** Letters shown `elapsed` ms after the fall starts. */
export function lettersShown(elapsed: number, typeStart: number, charMs: number, letters: number): number {
  if (elapsed < typeStart) return 0
  if (charMs <= 0) return letters
  return Math.min(letters, Math.floor((elapsed - typeStart) / charMs) + 1)
}

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)

/** The counted balance `elapsed` ms after the fall starts: 0 before, `from` → `to` (eased), then `to`. */
export function countedBalance(elapsed: number, start: number, duration: number, to: number, from = 0): number {
  if (elapsed <= start) return from
  if (duration <= 0 || elapsed >= start + duration) return to
  return Math.round(from + (to - from) * easeOutCubic((elapsed - start) / duration))
}

/** How much of the glass is left (1 → 0) for the fall's progress (0 → 1, may overshoot). */
export const glassLeft = (progress: number) => Math.min(1, Math.max(0, 1 - progress))

export const toRadians = (degrees: number) => (degrees * Math.PI) / 180
