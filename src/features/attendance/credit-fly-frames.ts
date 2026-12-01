/*
 * The coins that fly from the home 「출석하고 [🪙 1,500] 받기」 button to the header's credit chip (user request
 * 2026-12-01). Frame by frame, 100 ms a frame (the game-UI feel of the home path): a coin shows one position for a
 * frame, then jumps to the next. This file is the pure part (the positions); credit-fly.ts draws them.
 */

export const COIN_FRAME_MS = 100
/** Frames one coin shows, from the button to the chip (6 × 100 ms = 0.6 s; the last frame is on the chip, then it is gone). */
export const COIN_FLIGHT_FRAMES = 6
/** Coins, one frame apart: the last lands at (COINS - 1 + FLIGHT) frames = 0.8 s. */
export const COIN_COUNT = 3

export type Point = { x: number; y: number }
export type CoinFrame = Point & { scale: number }

/** Where coin `index` is on frame `frame` (0 … COIN_FLIGHT_FRAMES - 1; the last frame is on the chip itself). */
export function coinFrame(from: Point, to: Point, index: number, frame: number): CoinFrame {
  const t = Math.min(1, Math.max(0, frame / (COIN_FLIGHT_FRAMES - 1)))
  // Slow off the button, quick into the chip, with a small sideways bow that differs per coin so they do not stack.
  const eased = t * t * (3 - 2 * t) * 0.35 + t * t * 0.65
  const bow = Math.sin(Math.PI * t) * (index - (COIN_COUNT - 1) / 2) * 36
  return {
    x: from.x + (to.x - from.x) * eased + bow,
    y: from.y + (to.y - from.y) * eased,
    scale: 1 - 0.25 * t,
  }
}

/** All the frames of coin `index`, from the button (frame 0) to the chip (the last; each shows for COIN_FRAME_MS). */
export function coinFrames(from: Point, to: Point, index: number): CoinFrame[] {
  return Array.from({ length: COIN_FLIGHT_FRAMES }, (_, frame) => coinFrame(from, to, index, frame))
}

/** When the first coin reaches the chip, from the start (ms): the chip bounces and counts up then. */
export const FIRST_ARRIVAL_MS = COIN_FLIGHT_FRAMES * COIN_FRAME_MS
/** When the last coin has landed and the overlay can go (ms). */
export const FLIGHT_END_MS = (COIN_COUNT - 1 + COIN_FLIGHT_FRAMES) * COIN_FRAME_MS
