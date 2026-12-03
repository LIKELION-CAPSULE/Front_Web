/**
 * Motion for the "졸던 채린 깨우기" login draft (DEV only): pure timelines, no DOM, so Node tests can check them.
 *
 * The v2 player's `track(params)` takes Live2D standard parameter ids in Live2D units (README of the model bundle) and
 * only holds them for a short moment, so the stage sends a pose every frame while it drives the face and simply stops
 * sending to hand the face back to the player (blinking, gaze, expressions).
 */

export type TrackParams = Partial<
  Record<
    | 'ParamEyeLOpen'
    | 'ParamEyeROpen'
    | 'ParamAngleX'
    | 'ParamAngleY'
    | 'ParamAngleZ'
    | 'ParamMouthOpenY'
    // v2 ids: `mouthOpen` (see tapBurstMouthPose) and the head / body turn of PasswordHead (see passwordShutPose).
    | 'mouthOpen'
    | 'angleX'
    | 'angleY'
    | 'bodyX',
    number
  >
>

/** Pose of `src/assets/characters/chaerin-v2/chaerin-v2-doze.webp` (eyes shut, head bowed and tilted, lips apart). */
export const DOZE_STILL_POSE = {
  ParamEyeLOpen: 0,
  ParamEyeROpen: 0,
  ParamAngleX: -4,
  ParamAngleY: -30,
  ParamAngleZ: 7,
  ParamMouthOpenY: 0.05,
} as const satisfies TrackParams

export const DOZE_TIMINGS_MS = {
  /** One nod: head jerks up, then slowly sinks again. */
  nodPeriod: 4600,
  /** Live2D wake-up: stir → blinks → yawn → look → smile + greeting. */
  wakeYawnAt: 850,
  wakeYawnEnd: 1650,
  wakeGreetAt: 1800,
  /** Still-image wake-up (no Live2D): doze → yawn → happy crossfades. */
  staticYawnAt: 200,
  staticHappyAt: 1050,
  staticGreetAt: 1450,
  /** Reduced motion: one crossfade straight to the smile. */
  reducedGreetAt: 150,
  /** Falling back asleep (eyes droop, head sinks) before the nod cycle resumes. */
  fallAsleep: 2400,
  /** Wakes up on her own after this long, so nobody misses the greeting. */
  autoWake: 10_000,
  /** The pointer has to stay near her face this long (a cursor passing by does not wake her). */
  nearDwell: 300,
  /** No pointer / keyboard input for this long while awake: she dozes off again. */
  redozeIdle: 60_000,
  /** Tap while awake: shy face this long. */
  shyHold: 1600,
  /** Live2D canvas crossfade over the still once the model is ready. */
  liveFade: 420,
} as const

/** True when the name's last syllable has a final consonant (받침), for the particles that follow it. */
function hasBatchim(name: string): boolean {
  const last = name.charCodeAt(name.length - 1)
  return last >= 0xac00 && last <= 0xd7a3 && (last - 0xac00) % 28 !== 0
}

/**
 * What the dialogue box says while she is not awake yet: a narration in the service's 해요체 (UX review 1-5; her own
 * lines are hers). Dozing: how to wake her (`keyboard` once her button has keyboard focus); waking: that she is coming
 * round. The particle 이/가 follows the name's last syllable.
 */
export function dozeNarration(name: string, state: 'pointer' | 'keyboard' | 'waking'): string {
  const subject = `${name}${hasBatchim(name) ? '이' : '가'}`
  if (state === 'waking') return `${subject} 깨어나고 있어요`
  return `${subject} 졸고 있어요 · ${state === 'keyboard' ? 'Enter 키로 깨워 보세요' : '눌러서 깨워 보세요'}`
}

/** Just woken: the 앗 owns up to having dozed off (the plain greeting is desktop-config's '왔어? 기다리고 있었어.'). */
export const DOZE_GREETING = '앗, 왔어? 기다리고 있었어.'

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const lerp = (a: number, b: number, t: number) => a + (b - a) * clamp01(t)
const easeOutCubic = (t: number) => 1 - (1 - clamp01(t)) ** 3
const easeInQuad = (t: number) => clamp01(t) ** 2
const easeInOut = (t: number) => {
  const x = clamp01(t)
  return x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2
}

/** Head angle at the top of a nod (after the jerk) and at the bottom (= the still). */
const NOD_UP_Y = -6
const NOD_DOWN_Y = DOZE_STILL_POSE.ParamAngleY

/**
 * Dozing pose at `t` ms into the nod cycle. `t = 0` is the deepest point, identical to the doze still, so the live
 * model can fade in over the still without a jump. `lean` (0…1, 1 = deepest) drives the small CSS body lean.
 */
export function dozePose(t: number): { params: TrackParams; lean: number } {
  const period = DOZE_TIMINGS_MS.nodPeriod
  const p = (((t % period) + period) % period) / period
  let y: number
  if (p < 0.08) y = lerp(NOD_DOWN_Y, NOD_UP_Y, easeOutCubic(p / 0.08)) // 꾸벅: jerk up
  else if (p < 0.2) y = lerp(NOD_UP_Y, NOD_UP_Y - 2, easeOutCubic((p - 0.08) / 0.12)) // settle
  else y = lerp(NOD_UP_Y - 2, NOD_DOWN_Y, easeInQuad((p - 0.2) / 0.8)) // slowly sinking
  const lean = clamp01((NOD_UP_Y - y) / (NOD_UP_Y - NOD_DOWN_Y))
  // A tiny peek right after the jerk, then the eyes fall shut again.
  const peek = p > 0.03 && p < 0.14 ? Math.sin(((p - 0.03) / 0.11) * Math.PI) * 0.16 : 0
  const drift = Math.sin((t / 9000) * Math.PI * 2) * 2
  return {
    params: {
      ParamEyeLOpen: peek,
      ParamEyeROpen: peek,
      ParamAngleX: DOZE_STILL_POSE.ParamAngleX + drift,
      ParamAngleY: y,
      ParamAngleZ: lerp(3, DOZE_STILL_POSE.ParamAngleZ, lean),
      ParamMouthOpenY: DOZE_STILL_POSE.ParamMouthOpenY * lean,
    },
    lean,
  }
}

/** Piecewise-linear eye openness while waking: two flutters, then open. */
const WAKE_EYES: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [300, 0.18],
  [420, 0],
  [620, 0.62],
  [720, 0.22],
  [850, 0.88],
]

function eyesAt(t: number): number {
  let previous: readonly [number, number] = [0, 0]
  for (const point of WAKE_EYES) {
    if (t <= point[0]) return point[0] === previous[0] ? point[1] : lerp(previous[1], point[1], (t - previous[0]) / (point[0] - previous[0]))
    previous = point
  }
  return previous[1]
}

/**
 * Face the stage sends while waking (Live2D). `null` once the player has the face back (after the greeting cue).
 * During the yawn the eyes are left to the `yawn` expression (it closes them), only the head is tracked.
 */
export function wakePose(t: number, from: TrackParams = DOZE_STILL_POSE): TrackParams | null {
  const { wakeYawnAt, wakeYawnEnd, wakeGreetAt } = DOZE_TIMINGS_MS
  if (t >= wakeGreetAt) return null
  const fromY = from.ParamAngleY ?? NOD_DOWN_Y
  const fromZ = from.ParamAngleZ ?? DOZE_STILL_POSE.ParamAngleZ
  const fromX = from.ParamAngleX ?? DOZE_STILL_POSE.ParamAngleX
  const fromMouth = from.ParamMouthOpenY ?? 0
  if (t < wakeYawnAt) {
    // Stir: the head comes up, the eyes flutter open.
    const lift = easeOutCubic(t / 320)
    const eyes = eyesAt(t)
    return {
      ParamEyeLOpen: eyes,
      ParamEyeROpen: eyes,
      ParamAngleX: lerp(fromX, 0, lift),
      ParamAngleY: lerp(fromY, -5, lift),
      ParamAngleZ: lerp(fromZ, 2, lift),
      ParamMouthOpenY: lerp(fromMouth, 0, lift),
    }
  }
  if (t < wakeYawnEnd) {
    // Yawn: head tips back and to the side, then returns.
    const u = (t - wakeYawnAt) / (wakeYawnEnd - wakeYawnAt)
    const arc = Math.sin(u * Math.PI)
    return { ParamAngleX: 0, ParamAngleY: lerp(-5, 0, u) + arc * 9, ParamAngleZ: lerp(2, 0, u) - arc * 5 }
  }
  // Eyes fully open and head level, handed back to the player right after.
  const u = (t - wakeYawnEnd) / (wakeGreetAt - wakeYawnEnd)
  const eyes = lerp(0.85, 1, u)
  return { ParamEyeLOpen: eyes, ParamEyeROpen: eyes, ParamAngleX: 0, ParamAngleY: 0, ParamAngleZ: 0 }
}

/** Falling back asleep (Live2D): eyes droop (one last fight), head sinks; ends on `dozePose(0)`. */
export function fallAsleepPose(t: number): TrackParams {
  const d = DOZE_TIMINGS_MS.fallAsleep
  const eyes = t < 700 ? lerp(1, 0.45, t / 700) : t < 950 ? lerp(0.45, 0.7, (t - 700) / 250) : lerp(0.7, 0, (t - 950) / 850)
  const sink = easeInOut(t / d)
  return {
    ParamEyeLOpen: eyes,
    ParamEyeROpen: eyes,
    ParamAngleX: lerp(0, DOZE_STILL_POSE.ParamAngleX, sink),
    ParamAngleY: lerp(0, DOZE_STILL_POSE.ParamAngleY, sink),
    ParamAngleZ: lerp(0, DOZE_STILL_POSE.ParamAngleZ, sink),
    ParamMouthOpenY: lerp(0, DOZE_STILL_POSE.ParamMouthOpenY, sink),
  }
}

/**
 * Password field focused while she is awake (Live2D): she shuts her eyes ("안 볼게~ 😌") with a small head tilt and turns
 * her head away from the field (2026-12-01 user decision), over the `happy` expression's smile. The expression alone
 * cannot do it: v2 expressions only set eye *openness* that the player's blink multiplies, and none of them is shut, so
 * the stage drives the face with `track` (as it does for the doze) and hands it back once she is facing where she was
 * with her eyes open.
 *
 * `shut` is a 0…1 weight (1 = shut) that moves at a constant rate, so focusing and leaving the field in quick
 * succession reverses from wherever it is instead of jumping.
 */
export const PASSWORD_SHUT = {
  /** Open → shut. */
  closeMs: 220,
  /** Shut → open again. */
  openMs: 280,
  /** Head tilt when shut (`ParamAngleZ`, Live2D degrees): mate-reactions' `passwordFocus` `tiltDeg`, as on Cubism. */
  tiltDeg: 9,
  /**
   * Turning away (v2 units, ±1 = the model's full range, ±30° for the head and ±10° for the body): clear but keeping
   * her face on screen — about 21° sideways (a level field: the form beside her) or 10° up (a field below her).
   */
  turnX: 0.7,
  turnY: 0.35,
  bodyX: 0.4,
} as const

/** Head / body of PASSWORD_SHUT in the player's own ids and units (AlivingRenderer.readParams gives the same). */
export interface PasswordHead {
  angleX: number
  angleY: number
  bodyX: number
}

export const PASSWORD_HEAD_IDS = ['angleX', 'angleY', 'bodyX'] as const

/**
 * Where she turns, away from the focused field: the opposite of the direction from her face to the field (both in
 * viewport px, y down). Wide screen: the form is on her right, so she turns to the screen's left (and a little up, the
 * field being a bit lower than her face). Half screen (≤ 959px, the stage above the form): the field is below her, so
 * she lifts her chin. Null when the two points coincide or are not finite.
 */
export function passwordTurn(face: { x: number; y: number }, field: { x: number; y: number }): PasswordHead | null {
  const dx = field.x - face.x
  const dy = field.y - face.y
  const length = Math.hypot(dx, dy)
  if (!Number.isFinite(length) || length < 1) return null
  const ux = dx / length
  const uy = dy / length
  // Away: x against the field's side (+angleX looks to the screen's right); y up when the field is lower (+angleY looks
  // up), never down (a field above her would mean bowing her head, which reads as looking, not looking away).
  return {
    angleX: -ux * PASSWORD_SHUT.turnX,
    angleY: Math.max(0, uy) * PASSWORD_SHUT.turnY,
    bodyX: -ux * PASSWORD_SHUT.bodyX,
  }
}

/** A 0…1 weight after `dtMs` toward `target`, at a constant rate: `riseMs` for 0 → 1, `fallMs` for 1 → 0. */
function stepWeight(weight: number, target: 0 | 1, dtMs: number, riseMs: number, fallMs: number): number {
  const dt = Math.max(0, dtMs)
  return target === 1 ? Math.min(1, weight + dt / riseMs) : Math.max(0, weight - dt / fallMs)
}

/** Next `shut` weight after `dtMs` toward `target` (0 open, 1 shut). */
export function stepPasswordShut(shut: number, target: 0 | 1, dtMs: number): number {
  return stepWeight(shut, target, dtMs, PASSWORD_SHUT.closeMs, PASSWORD_SHUT.openMs)
}

/**
 * Face for a `shut` weight. The eyelids and the head's roll: the player does not move the roll (`ParamAngleZ`) itself,
 * so it starts and ends at 0 without a jump. The turn (`turn`, see passwordTurn) goes from where her head and body were
 * when she started (`from`, AlivingRenderer.readParams) and back there, so neither end jumps; the player eases from
 * there to its own gaze once the face is handed back. Without `from` or `turn` the head is left where it is.
 */
export function passwordShutPose(shut: number, from?: Partial<PasswordHead> | null, turn?: PasswordHead | null): TrackParams {
  const s = easeInOut(shut)
  const pose: TrackParams = {
    ParamEyeLOpen: 1 - s,
    ParamEyeROpen: 1 - s,
    ParamAngleZ: PASSWORD_SHUT.tiltDeg * s,
  }
  if (!from || !turn) return pose
  for (const id of PASSWORD_HEAD_IDS) {
    const start = from[id]
    if (typeof start === 'number' && Number.isFinite(start)) pose[id] = lerp(start, turn[id], s)
  }
  return pose
}

/**
 * Poking her eight times in a row while she is awake (2026-12-01 user request): the tap's shy face with her mouth
 * open, and 「왜..왜그래」. Only taps less than `maxGapMs` apart count; after the reaction, taps during `cooldownMs`
 * are not counted, so a long burst sets it off again only after another full eight.
 */
export const TAP_BURST = {
  taps: 8,
  maxGapMs: 700,
  /** How long the reaction (shy face, open mouth) holds before she goes back to how she was. */
  holdMs: 2200,
  cooldownMs: 3000,
  /** Mouth: closed → open, and back. */
  openMs: 120,
  closeMs: 220,
  /** How far the mouth opens (`ParamMouthOpenY`, 0…1). */
  mouthOpen: 0.75,
} as const

export interface TapBurstCounter {
  count: number
  lastAt: number
  cooldownUntil: number
}

export const TAP_BURST_RESET: TapBurstCounter = { count: 0, lastAt: Number.NEGATIVE_INFINITY, cooldownUntil: Number.NEGATIVE_INFINITY }

/** Counts a tap at `now` (ms). `fired` is true on the tap that completes the burst. */
export function countTap(counter: TapBurstCounter, now: number): { counter: TapBurstCounter; fired: boolean } {
  if (now < counter.cooldownUntil) return { counter: { ...counter, count: 0, lastAt: now }, fired: false }
  const count = now - counter.lastAt <= TAP_BURST.maxGapMs ? counter.count + 1 : 1
  if (count >= TAP_BURST.taps) {
    return { counter: { count: 0, lastAt: now, cooldownUntil: now + TAP_BURST.cooldownMs }, fired: true }
  }
  return { counter: { ...counter, count, lastAt: now }, fired: false }
}

/** Next mouth weight after `dtMs` toward `target` (0 closed, 1 open). */
export function stepTapBurstMouth(open: number, target: 0 | 1, dtMs: number): number {
  return stepWeight(open, target, dtMs, TAP_BURST.openMs, TAP_BURST.closeMs)
}

/**
 * Mouth for a weight. No v2 expression opens the mouth with the shy face, so it is tracked like the eyelids. Sent
 * under both ids: `ParamMouthOpenY` is the contract's (Live2D standard), and the v2 id `mouthOpen` keeps the player's
 * expression cross-fade (which writes `mouthOpen` after tracking for 0.3 s whenever the expression is set again) from
 * closing it over; a player that knows only one of them sets the same parameter.
 */
export function tapBurstMouthPose(open: number): TrackParams {
  const value = TAP_BURST.mouthOpen * easeInOut(open)
  return { ParamMouthOpenY: value, mouthOpen: value }
}

/** Expression cues of the Live2D wake-up (v2 expression names; `null` = neutral). */
export const WAKE_EXPRESSION_CUES: ReadonlyArray<{ at: number; expression: string | null }> = [
  { at: DOZE_TIMINGS_MS.wakeYawnAt, expression: 'yawn' },
  { at: DOZE_TIMINGS_MS.wakeYawnEnd, expression: null },
  { at: DOZE_TIMINGS_MS.wakeGreetAt, expression: 'happy' },
]

/** Still pictures of the wake-up without Live2D: doze → yawn → happy. */
export type DozeStill = 'doze' | 'yawn' | 'happy'

/** Stage phases: dozing (nodding), waking (the wake-up sequence), awake, falling (back to sleep). */
export type DozePhase = 'dozing' | 'waking' | 'awake' | 'falling'

/**
 * The live model stopped being ready after it was shown (a frame threw, the GPU went away): the stills take over in
 * the state she is in. Dozing or falling asleep → the doze still, nodding; waking → skip to the end (smile and
 * greeting), since the live wake cues are dropped; awake → the smile.
 */
export function recoverFromLiveLoss(phase: DozePhase): { phase: 'dozing' | 'awake'; still: 'doze' | 'happy'; finishWake: boolean } {
  switch (phase) {
    case 'dozing':
    case 'falling':
      return { phase: 'dozing', still: 'doze', finishWake: false }
    case 'waking':
      return { phase: 'awake', still: 'happy', finishWake: true }
    case 'awake':
      return { phase: 'awake', still: 'happy', finishWake: false }
  }
}

export function wakeGreetDelay(mode: 'live' | 'static', reducedMotion: boolean): number {
  if (reducedMotion) return DOZE_TIMINGS_MS.reducedGreetAt
  return mode === 'live' ? DOZE_TIMINGS_MS.wakeGreetAt : DOZE_TIMINGS_MS.staticGreetAt
}

/**
 * Development-only query on /login (the stage reads it only under `import.meta.env.DEV`): `static=1` forces the
 * still-image path (what production shows until the login mate API exists), `doze=awake` starts already awake (UI
 * review captures).
 */
export function parseDozeDevQuery(search: string): { forceStatic: boolean; forceAwake: boolean } {
  const params = new URLSearchParams(search)
  const raw = params.get('static')?.trim().toLowerCase()
  return {
    forceStatic: raw === '1' || raw === 'true',
    forceAwake: params.get('doze')?.trim().toLowerCase() === 'awake',
  }
}
