/**
 * How the lit area moves in the service tour (user decision 2026-11-26: 「좀 더 움직임이 자연스러우면 좋겠다」; since
 * 2026-11-30 there is no cursor, the light moves by itself from one step's area to the next). Pure numbers, no DOM, so
 * Node tests can check them; ServiceTour.tsx and tour-spotlight.ts use them.
 *
 * - A move's length follows the distance (a log, like a hand reaching): 300 ms for a nudge, 800 ms across the screen.
 * - Its progress is minimum-jerk: it speeds up from rest and slows down onto the target.
 * - The lit area's edges follow that progress on a spring (motion's `spring`): a soft trail, settling just after.
 */

/** Shortest and longest move. */
export const MOVE_MIN_MS = 300
export const MOVE_MAX_MS = 800

/** A move's length for a distance in px: 300 ms up close, growing with log2 of the distance, 800 ms at most. */
export function moveDuration(distance: number): number {
  const ms = 260 + 110 * Math.log2(1 + Math.max(0, distance) / 40)
  return Math.round(Math.min(MOVE_MAX_MS, Math.max(MOVE_MIN_MS, ms)))
}

/**
 * The minimum-jerk progress (0–1) at time `t` (0–1) that starts at speed `v0` and ends at speed `v1` — speeds as
 * multiples of the average (1 = the move's average speed), with no acceleration at either end. With 0 and 0 it is the
 * classic 10t³ − 15t⁴ + 6t⁵ of an unhurried human reach.
 */
export function reachProgress(t: number, v0 = 0, v1 = 0): number {
  const p = Math.min(1, Math.max(0, t))
  const r = 1 - v0
  const q = v1 - v0
  const a3 = 10 * r - 4 * q
  const a4 = 7 * q - 15 * r
  const a5 = 6 * r - 3 * q
  return v0 * p + p * p * p * (a3 + p * (a4 + p * a5))
}

/**
 * The lit area's spring (motion's `spring`, physics form so it keeps its velocity when retargeted). It chases the
 * move's own progress (tour-spotlight.ts), so the light trails a little and settles just after the move ends:
 * `visualDuration` 0.2 × the move (60–160 ms) and bounce 0.1 (damping ratio 0.9) — about 3–4 px behind at the end,
 * on it within a pixel 17–50 ms later, never past it (Node tests check these).
 */
export const SPOT_SPRING_BOUNCE = 0.1
export const SPOT_SPRING_VISUAL = 0.2

export function spotSpring(moveMs: number) {
  const visualDuration = (Math.max(MOVE_MIN_MS, moveMs) * SPOT_SPRING_VISUAL) / 1000
  const dampingRatio = 1 - SPOT_SPRING_BOUNCE
  // motion's own mapping from visualDuration/bounce (spring.mjs), written out so the spring keeps inherited velocity.
  const stiffness = ((2 * Math.PI) / (visualDuration * 1.2)) ** 2
  return { stiffness, damping: 2 * dampingRatio * Math.sqrt(stiffness), mass: 1, restDelta: 0.5, restSpeed: 10 }
}
