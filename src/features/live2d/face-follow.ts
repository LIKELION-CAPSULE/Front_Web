import type { FacePose } from '../media/face-pose.ts'

/*
 * The 「나」 avatar follows the user's face (user decision 2026-12-01, VTuber-like): head direction, blinks and the open
 * mouth, read by the vision worker (media/face-pose.ts) and drawn by the Cubism stage (live2d-stage.ts `setFaceSource`).
 *
 * - Like a mirror: the user turns to their right, the avatar turns to the screen's right (the self camera is mirrored
 *   too, connections.css). The camera's picture is not mirrored, so yaw changes sign (ParamAngleX > 0 looks toward the
 *   screen's right); a tilt counterclockwise in the picture is clockwise in the mirror, which is ParamAngleZ > 0 (checked
 *   on the models, 2026-12-01), so roll keeps its sign. The user's left eye is the avatar's right eye (the one on the
 *   screen's left).
 * - Smoothing in two steps: each sample goes through a One-Euro filter (little lag when moving fast, steady when still)
 *   and a small dead zone; every drawn frame then eases toward it under a top speed, so a 15–30 Hz signal is drawn
 *   smoothly at 30 fps and a bad sample never snaps the head. Fast enough to read as live (about 60–80 ms behind).
 * - Where the user sits off the camera's axis (a camera at the side or above the screen), the head's resting yaw and
 *   pitch drift into a neutral over several seconds, only while within `NEUTRAL_RANGE` of it, so turning away and
 *   back is never absorbed.
 * - Losing the face (or no sample for `STALE_MS`) fades the following out (`FADE_OUT_MS`) back to the model's own idle
 *   motion; finding it fades back in.
 */
export const FACE_FOLLOW = {
  /** Head angle gain (degrees of avatar per degree of head) and the model's range (Cubism ParamAngleX/Y/Z ±30). */
  ANGLE_GAIN: 1,
  ANGLE_LIMIT: 30,
  /** ParamBodyAngleX follows the head's yaw this much (the body turns a little with the head), its range ±10. */
  BODY_GAIN: 0.3,
  BODY_LIMIT: 10,
  /** Blendshape eyeBlink at or under OPEN reads as fully open, at or over CLOSED as shut (scores rarely reach 0 or 1). */
  BLINK_OPEN: 0.2,
  BLINK_CLOSED: 0.55,
  /** Both eyes take the more closed one unless they differ by more than this (a wink). */
  WINK_DIFFERENCE: 0.5,
  /** jawOpen at or under MOUTH_MIN reads as closed, MOUTH_MIN + MOUTH_SPAN fully open; mouthClose pulls it shut. */
  MOUTH_MIN: 0.05,
  MOUTH_SPAN: 0.4,
  MOUTH_CLOSE_WEIGHT: 0.5,
  /** One-Euro filters (Casiez et al. 2012): angles (degrees) and the 0–1 eye and mouth levels. */
  ANGLE_FILTER: { minCutoff: 1.2, beta: 0.04, dCutoff: 1 },
  LEVEL_FILTER: { minCutoff: 3, beta: 2, dCutoff: 1 },
  /** Changes of the filtered head under this many degrees are held (no shimmer while still). */
  DEAD_ZONE: 0.6,
  /** Per drawn frame: time constants of the ease toward the latest sample (ms) and the head's top speed (°/s). */
  ANGLE_EASE_MS: 45,
  LEVEL_EASE_MS: 25,
  MAX_DEGREES_PER_SECOND: 360,
  /** The fade between following and idle. */
  FADE_IN_MS: 150,
  FADE_OUT_MS: 400,
  /** No sample for this long counts as a lost face (the detector stalled or the tab went away). */
  STALE_MS: 500,
  /** A face back after this long starts its filters afresh. */
  RESTART_MS: 1000,
  /** Neutral drift: its time constant and the range around it that drifts (degrees). */
  NEUTRAL_MS: 8000,
  NEUTRAL_RANGE: 12,
} as const

/** What the stage applies: the following's weight (0 idle … 1 the face) and the Cubism parameter values. */
export type AvatarFaceParams = {
  weight: number
  angleX: number
  angleY: number
  angleZ: number
  bodyAngleX: number
  eyeLOpen: number
  eyeROpen: number
  mouthOpen: number
}
type Channel = Exclude<keyof AvatarFaceParams, 'weight'>
const CHANNELS: readonly Channel[] = ['angleX', 'angleY', 'angleZ', 'bodyAngleX', 'eyeLOpen', 'eyeROpen', 'mouthOpen']
const ANGLES = new Set<Channel>(['angleX', 'angleY', 'angleZ', 'bodyAngleX'])
const REST: Readonly<Record<Channel, number>> = { angleX: 0, angleY: 0, angleZ: 0, bodyAngleX: 0, eyeLOpen: 1, eyeROpen: 1, mouthOpen: 0 }

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const unit = (value: number) => clamp(value, 0, 1)

/** Eye openness (Cubism EyeOpen, 1 open … 0 shut) from a blink score. */
export function eyeOpenFromBlink(blink: number) {
  const { BLINK_OPEN, BLINK_CLOSED } = FACE_FOLLOW
  return 1 - unit((blink - BLINK_OPEN) / (BLINK_CLOSED - BLINK_OPEN))
}

/** Mouth openness (Cubism MouthOpenY, 0–1) from jawOpen, less what mouthClose says is shut. */
export function mouthOpenFromPose(jawOpen: number, mouthClose: number) {
  const { MOUTH_MIN, MOUTH_SPAN, MOUTH_CLOSE_WEIGHT } = FACE_FOLLOW
  return unit((jawOpen - MOUTH_CLOSE_WEIGHT * mouthClose - MOUTH_MIN) / MOUTH_SPAN)
}

/**
 * A pose → the avatar's target values, mirrored (see the top). `neutral` is the resting head (degrees, the picture's
 * own yaw and pitch). `syncEyes` gives both eyes the more closed one (steadier, and a half-closed eye from the camera's
 * angle never shows as a wink) unless they differ by more than `WINK_DIFFERENCE`.
 */
export function mapFacePose(pose: FacePose, { neutral = { yaw: 0, pitch: 0 }, syncEyes = true }: {
  neutral?: { yaw: number; pitch: number }
  syncEyes?: boolean
} = {}): Record<Channel, number> {
  const { ANGLE_GAIN, ANGLE_LIMIT, BODY_GAIN, BODY_LIMIT, WINK_DIFFERENCE } = FACE_FOLLOW
  const angle = (value: number) => clamp(value * ANGLE_GAIN, -ANGLE_LIMIT, ANGLE_LIMIT)
  // Mirror: the picture's right is the user's left, so the avatar turns the other way round (and tilts the same way).
  const angleX = angle(-(pose.yaw - neutral.yaw))
  // The user's left eye is the avatar's right eye.
  let eyeR = eyeOpenFromBlink(pose.blinkLeft)
  let eyeL = eyeOpenFromBlink(pose.blinkRight)
  if (syncEyes && Math.abs(eyeL - eyeR) <= WINK_DIFFERENCE) eyeL = eyeR = Math.min(eyeL, eyeR)
  return {
    angleX,
    angleY: angle(pose.pitch - neutral.pitch),
    angleZ: angle(pose.roll),
    bodyAngleX: clamp(angleX * BODY_GAIN, -BODY_LIMIT, BODY_LIMIT),
    eyeLOpen: eyeL,
    eyeROpen: eyeR,
    mouthOpen: mouthOpenFromPose(pose.jawOpen, pose.mouthClose),
  }
}

/** One-Euro filter: a low-pass whose cutoff rises with speed (`minCutoff` Hz at rest, + `beta` per unit/s). */
export class OneEuroFilter {
  private value: number | null = null
  private derivative = 0
  private at = 0
  private readonly minCutoff: number
  private readonly beta: number
  private readonly dCutoff: number
  constructor({ minCutoff, beta, dCutoff }: { minCutoff: number; beta: number; dCutoff: number }) {
    this.minCutoff = minCutoff
    this.beta = beta
    this.dCutoff = dCutoff
  }
  /** `at` in ms. The first sample (and one at or before the last time) passes through. */
  filter(value: number, at: number) {
    if (this.value === null || !(at > this.at)) {
      if (this.value === null) this.value = value
      this.at = at
      return this.value
    }
    const dt = (at - this.at) / 1000
    this.at = at
    const alpha = (cutoff: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt))
    const rawDerivative = (value - this.value) / dt
    this.derivative += alpha(this.dCutoff) * (rawDerivative - this.derivative)
    this.value += alpha(this.minCutoff + this.beta * Math.abs(this.derivative)) * (value - this.value)
    return this.value
  }
  reset() { this.value = null; this.derivative = 0 }
}

/** Moves `from` toward `to` over `dt` ms: an ease with time constant `easeMs`, no faster than `maxPerMs` (optional). */
export function easeToward(from: number, to: number, dt: number, easeMs: number, maxPerMs = Infinity) {
  if (!(dt > 0)) return from
  const step = (to - from) * (1 - Math.exp(-dt / easeMs))
  const limit = maxPerMs * dt
  return from + clamp(step, -limit, limit)
}

/**
 * Turns the worker's samples into what each drawn frame applies (see the top). `push` per sample (`null`: no face in
 * that frame), `read` per drawn frame; times are performance.now() ms.
 */
export class FaceFollower {
  private readonly filters = new Map<Channel, OneEuroFilter>(CHANNELS.map((channel) => [
    channel, new OneEuroFilter(ANGLES.has(channel) ? FACE_FOLLOW.ANGLE_FILTER : FACE_FOLLOW.LEVEL_FILTER),
  ]))
  private target: Record<Channel, number> = { ...REST }
  private current: Record<Channel, number> = { ...REST }
  private weight = 0
  private present = false
  private lastSampleAt = -Infinity
  private lastFaceAt = -Infinity
  private readAt: number | null = null
  private neutral: { yaw: number; pitch: number } | null = null
  private readonly syncEyes: boolean
  constructor({ syncEyes = true }: { syncEyes?: boolean } = {}) {
    this.syncEyes = syncEyes
  }

  push(pose: FacePose | null, at: number) {
    this.lastSampleAt = at
    if (!pose) { this.present = false; return }
    if (at - this.lastFaceAt > FACE_FOLLOW.RESTART_MS) {
      for (const filter of this.filters.values()) filter.reset()
      this.neutral = null
    }
    const sinceFace = this.neutral ? at - this.lastFaceAt : 0
    this.lastFaceAt = at
    this.present = true
    this.neutral = this.driftNeutral(pose, sinceFace)
    const raw = mapFacePose(pose, { neutral: this.neutral, syncEyes: this.syncEyes })
    for (const channel of CHANNELS) {
      const value = this.filters.get(channel)!.filter(raw[channel], at)
      // The dead zone holds the head through sub-degree shimmer; eye and mouth levels pass as they are.
      if (!ANGLES.has(channel) || Math.abs(value - this.target[channel]) >= FACE_FOLLOW.DEAD_ZONE) this.target[channel] = value
    }
  }

  private driftNeutral(pose: FacePose, dt: number) {
    if (!this.neutral) return { yaw: 0, pitch: 0 }
    const { NEUTRAL_MS, NEUTRAL_RANGE } = FACE_FOLLOW
    const drift = (neutral: number, value: number) =>
      Math.abs(value - neutral) <= NEUTRAL_RANGE ? neutral + (value - neutral) * (1 - Math.exp(-dt / NEUTRAL_MS)) : neutral
    return { yaw: drift(this.neutral.yaw, pose.yaw), pitch: drift(this.neutral.pitch, pose.pitch) }
  }

  /** The values to draw now; null once fully faded out (the stage leaves the model alone). */
  read(now: number): AvatarFaceParams | null {
    const dt = this.readAt === null ? 0 : Math.min(250, Math.max(0, now - this.readAt))
    this.readAt = now
    const following = this.present && now - this.lastSampleAt <= FACE_FOLLOW.STALE_MS
    const fade = following ? FACE_FOLLOW.FADE_IN_MS : FACE_FOLLOW.FADE_OUT_MS
    this.weight = unit(this.weight + (following ? 1 : -1) * (dt / fade))
    if (this.weight === 0 && !following) {
      this.current = { ...REST }
      return null
    }
    const maxPerMs = FACE_FOLLOW.MAX_DEGREES_PER_SECOND / 1000
    for (const channel of CHANNELS) {
      this.current[channel] = ANGLES.has(channel)
        ? easeToward(this.current[channel], this.target[channel], dt, FACE_FOLLOW.ANGLE_EASE_MS, maxPerMs)
        : easeToward(this.current[channel], this.target[channel], dt, FACE_FOLLOW.LEVEL_EASE_MS)
    }
    return { weight: this.weight, ...this.current }
  }

  reset() {
    for (const filter of this.filters.values()) filter.reset()
    this.target = { ...REST }
    this.current = { ...REST }
    this.weight = 0
    this.present = false
    this.lastSampleAt = this.lastFaceAt = -Infinity
    this.readAt = null
    this.neutral = null
  }
}
