/**
 * Her mouth around talking (v2 player, 2026-12-01 user feedback). Dependency-free so Node's test runner loads it.
 *
 * While she talks the mouth is only the model's `talk` motion: 「O」, 「o」 and closed (its `mouthOpen` curve, narrowed
 * by `mouthWide` -0.55). When she stops, the mouth closes. Two things in the player got in the way:
 *
 * - An expression's own mouth. `happy` (행복) is `mouthForm` 1 + `mouthOpen` 0.4, a half-open smile; the player writes an
 *   expression's ids every frame, so the talk shapes under it were wide smiles and, once the talk motion faded, that
 *   half-open smile stayed for as long as the face was held.
 * - A stale base. A motion fades back to the value its id had when it started (`motion.base`, carried across the queued
 *   talk chunks). When the face changed during talking (`happy` → neutral when the line's hold ran out), nothing wrote
 *   `mouthOpen` any more and the talk motion ended on its start value: 0.4 with a flat `mouthForm`, an 「ㅇ」 left open
 *   until the next face that sets `mouthOpen`. Same for `mouthWide` (e.g. `sulky` -0.3 kept after `focus`).
 *
 * So from the start of talking until the next face after it, the renderer owns these ids (`AlivingRenderer`): the
 * face's `mouthOpen` and `mouthForm` are taken out of the player's expression and written before each frame, eased to
 * the targets below. Writing them every frame also stops the talk motion from restoring its stale start value (the
 * player restores only ids nobody else wrote). A face set after talking has ended hands the mouth back (a later yawn
 * opens hers again); one set while she talks stays under these rules.
 */

/** The mouth ids the renderer drives around talking. */
export const MOUTH_IDS = ['mouthOpen', 'mouthForm', 'mouthWide'] as const
export type MouthId = (typeof MOUTH_IDS)[number]
/** Ids taken out of the face while the renderer owns the mouth (it writes them itself). */
const FACE_MOUTH_IDS = new Set<string>(['mouthOpen', 'mouthForm'])

/** `talking`: the talk motion is on; `after`: it has ended and the face it ended on is still shown. */
export type MouthPhase = 'talking' | 'after'

/** How fast the mouth eases to its target (time constant): about 0.25 s to close. */
export const MOUTH_EASE_SECONDS = 0.08
/**
 * How fast the smile/frown flattens when she starts talking: under 5 % in 36 ms, while the talk motion has barely
 * begun to open the mouth (it fades in over 0.3 s: `mouthOpen` about 0.03 by then), so no open smile shows on the way
 * into 「O」.
 */
export const MOUTH_FORM_TALK_EASE_SECONDS = 0.012

/** The time constant for one id in one phase. */
export function mouthEaseSeconds(phase: MouthPhase, id: MouthId): number {
  return phase === 'talking' && id === 'mouthForm' ? MOUTH_FORM_TALK_EASE_SECONDS : MOUTH_EASE_SECONDS
}

/**
 * An open smile: a face that opens the mouth while smiling (`happy` 행복: `mouthOpen` 0.4 + `mouthForm` 1, the
 * half-open trapezoid). The call screen and its PiP never show it (2026-12-01 decision): with or without talking, the
 * mouth stays shut there and the smile stays (`faceWithoutOpen`). Other open mouths (a yawn's frown) are left alone.
 */
export function isOpenSmile(face: unknown): boolean {
  if (!face || typeof face !== 'object') return false
  const { mouthOpen, mouthForm } = face as Record<string, unknown>
  return typeof mouthOpen === 'number' && mouthOpen > 0 && typeof mouthForm === 'number' && mouthForm > 0
}

/** The face without `mouthOpen` (a copy): the mouth eases shut and stays there, the rest of the face unchanged. */
export function faceWithoutOpen(face: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const rest = { ...face }
  delete rest.mouthOpen
  return rest
}

/** `mouthOpen` at or below this counts as closed: the face's smile/frown comes back only then. */
export const MOUTH_CLOSED_AT = 0.05

/**
 * Where each mouth id goes. Closed (`mouthOpen` 0) in both phases: while talking the talk motion draws over it (its
 * curve wins at full weight, and blends from this value as it fades in and out). While talking the smile/frown is
 * flattened (`mouthForm` 0) so the shapes stay 「O」·「o」; after it the face's own form comes back once the mouth has
 * closed (`openNow`), so the last 「O」 never turns into an open smile on its way shut.
 */
export function mouthTargets(
  phase: MouthPhase,
  face: Readonly<Record<string, unknown>>,
  defaults: Readonly<Record<string, number>>,
  openNow = 0,
): Record<MouthId, number> {
  const own = (id: MouthId) => {
    const value = face[id]
    return typeof value === 'number' && Number.isFinite(value) ? value : (defaults[id] ?? 0)
  }
  return {
    mouthOpen: 0,
    mouthForm: phase === 'talking' || openNow > MOUTH_CLOSED_AT ? 0 : own('mouthForm'),
    mouthWide: own('mouthWide'),
  }
}

/** The face without the ids the renderer writes itself (a copy: the original is the model's expression table). */
export function faceWithoutMouth(face: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const rest: Record<string, unknown> = {}
  for (const [id, value] of Object.entries(face)) if (!FACE_MOUTH_IDS.has(id)) rest[id] = value
  return rest
}

/** One frame of easing from `current` to `target` over `dtSeconds` (exponential; dt is clamped to 0.1 s). */
export function easeMouth(current: number, target: number, dtSeconds: number, tau = MOUTH_EASE_SECONDS): number {
  const dt = Math.max(0, Math.min(0.1, dtSeconds))
  const next = current + (target - current) * (1 - Math.exp(-dt / tau))
  return Math.abs(next - target) < 1e-4 ? target : next
}
