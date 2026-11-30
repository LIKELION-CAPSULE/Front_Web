/*
 * Pacing and overload rules of the virtual background (use-virtual-background.ts). It runs beside the mate's Live2D on
 * the same laptop, so it asks for little: one frame in flight, at most 15 frames a second, small frames, nothing while
 * the tab is hidden. When even that is too much, the background turns itself off (back to the plain camera).
 */

/** At most 15 composited frames a second. */
export const VIRTUAL_BACKGROUND_FRAME_MS = 1000 / 15
/** Frames are scaled to this width (the tile is at most 220 CSS px wide; 2× for sharp screens). */
export const VIRTUAL_BACKGROUND_MAX_WIDTH = 448
/** The segmenter must be ready within this time (the MediaPipe runtime is usually already cached by face detection). */
export const VIRTUAL_BACKGROUND_STARTUP_MS = 30000
/** One frame that takes longer than this means the worker is stuck. */
export const VIRTUAL_BACKGROUND_STUCK_MS = 10000

/** Average round trip (frame out → composited) above which the device is treated as overloaded (under ~6 fps). */
export const OVERLOAD_AVERAGE_MS = 160
/** Frames measured before the average counts (the first GPU frames are slow while shaders compile). */
export const OVERLOAD_WARMUP_FRAMES = 12
/** The average has to stay over the limit this many frames in a row (a few seconds), so one hitch never turns it off. */
export const OVERLOAD_STREAK_FRAMES = 30

/** Smoothing of the moving average (exponential, ~10 frames). */
const SMOOTHING = 0.1

/** Counts round trips; `record` answers true once the background should give up. */
export class FrameBudget {
  private frames = 0
  private average = 0
  private streak = 0

  record(elapsedMs: number) {
    if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return false
    this.frames++
    this.average = this.frames === 1 ? elapsedMs : this.average + (elapsedMs - this.average) * SMOOTHING
    if (this.frames <= OVERLOAD_WARMUP_FRAMES) return false
    this.streak = this.average > OVERLOAD_AVERAGE_MS ? this.streak + 1 : 0
    return this.streak >= OVERLOAD_STREAK_FRAMES
  }

  /** The current moving average in ms (for measurements). */
  get averageMs() { return this.average }

  reset() {
    this.frames = 0
    this.average = 0
    this.streak = 0
  }
}

/** The frame size sent to the segmenter: the camera's aspect, at most `maxWidth` wide, never upscaled. */
export function frameSize(videoWidth: number, videoHeight: number, maxWidth = VIRTUAL_BACKGROUND_MAX_WIDTH) {
  if (!(videoWidth > 0) || !(videoHeight > 0)) return null
  const width = Math.min(videoWidth, maxWidth)
  return { width: Math.round(width), height: Math.max(1, Math.round((videoHeight * width) / videoWidth)) }
}

/** Whether the next frame may be taken now (paced, one in flight, only while the page is visible). */
export function frameDue({ now, lastAt, busy, visible }: { now: number; lastAt: number; busy: boolean; visible: boolean }) {
  return visible && !busy && now - lastAt >= VIRTUAL_BACKGROUND_FRAME_MS - 2
}
