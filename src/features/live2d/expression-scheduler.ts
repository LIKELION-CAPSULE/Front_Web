import type { ExpressionRef } from '../../shared/api/types.ts'
import {
  EXPRESSION_MIN_HOLD_MS, NOTICE_HOLD_MS, SPEECH_AFTER_TALK_MS, SPEECH_HOLD_BASE_MS, SPEECH_HOLD_MAX_MS, SPEECH_HOLD_MIN_MS, SPEECH_HOLD_PER_LETTER_MS,
} from './live2d-constants.ts'

/** State changes outrank lines, and lines outrank momentary gestures. */
export type ExpressionPriority = 'motion' | 'speech' | 'state'
const rank: Record<ExpressionPriority, number> = { motion: 1, speech: 2, state: 3 }

/**
 * `sticky` holds until the next state event; `release` ends a sticky face without showing a new one.
 * `followTalk` (a chat reply): the face stays while she talks (`setExpressionTalking`) and `SPEECH_AFTER_TALK_MS` after;
 * `ms` is only the fallback for a reply she never talks through.
 */
export type ExpressionHold = { ms: number; followTalk?: true } | 'sticky' | 'release'
export type ExpressionRequest = { file: string | null; priority: ExpressionPriority; hold: ExpressionHold }

/**
 * `talk` (faces that follow talking only): `waiting` for her to start (the fallback timer runs), `talking` (no end
 * yet), `after` (she stopped: the face fades at `until`, and any newcomer may replace it, whatever its rank).
 */
type Shown = { file: string; priority: ExpressionPriority; since: number; until: number | null; talk?: 'waiting' | 'talking' | 'after' }
/** `talking`: the screen's talking signal (her voice, else the typing line), set with `setExpressionTalking`. */
export type ExpressionSchedule = { shown: Shown | null; pending: ExpressionRequest | null; talking?: boolean }
/** `file` is the expression to fade to; `null` fades back to the default face. */
export type ExpressionCommand = { file: string | null }

// FOCUS · BREAK: retired 11-22 events, still produced by legacy local studies.
const STATE_EVENTS = new Set(['PRESENT', 'AWAY', 'RETURN', 'FOCUS', 'BREAK'])
/** How long the face of a tap on the mate stays (mate-tap.ts TAP_FACE_MS). */
const TAP_HOLD_MS = 1800

/** Where a server expression came from: an event's immediate response (18), its line (19), or a chat reply (20). */
export type ExpressionCue = {
  characterId: number
  expression: ExpressionRef | null | undefined
  event: string
  stage: 'notice' | 'speech'
  text?: string
}

export function createExpressionSchedule(): ExpressionSchedule {
  return { shown: null, pending: null }
}

/** How long a face that comes with a line stays: long enough to read the bubble. */
export function speechHold(text = '') {
  const letters = Array.from(text.trim()).length
  return Math.min(SPEECH_HOLD_MAX_MS, Math.max(SPEECH_HOLD_MIN_MS, SPEECH_HOLD_BASE_MS + letters * SPEECH_HOLD_PER_LETTER_MS))
}

/**
 * Maps a server cue to a scheduling request. Only the server's `file` is drawn; the emotion name is never interpreted.
 * Chat replies count as lines; state events (and their lines) as state changes; motion events notice at the lowest rank.
 */
export function expressionRequest(cue: ExpressionCue): ExpressionRequest | null {
  const file = cue.expression?.file || null
  if (cue.event === 'MESSAGE') return file ? { file, priority: 'speech', hold: { ms: speechHold(cue.text), followTalk: true } } : null
  if (STATE_EVENTS.has(cue.event)) {
    if (cue.event === 'AWAY') return file ? { file, priority: 'state', hold: 'sticky' } : null
    // A state change without a face still ends the away face it replaces.
    if (cue.stage === 'notice') return { file, priority: 'state', hold: file ? { ms: NOTICE_HOLD_MS } : 'release' }
    return file ? { file, priority: 'state', hold: { ms: speechHold(cue.text) } } : null
  }
  if (!file) return null
  // A tap on the mate (mate-tap.ts): a gesture-rank face for a moment.
  if (cue.event === 'TAP') return { file, priority: 'motion', hold: { ms: TAP_HOLD_MS } }
  return cue.stage === 'notice'
    ? { file, priority: 'motion', hold: { ms: NOTICE_HOLD_MS } }
    : { file, priority: 'speech', hold: { ms: speechHold(cue.text) } }
}

function current(schedule: ExpressionSchedule, now: number) {
  const shown = schedule.shown
  return shown && (shown.until === null || now < shown.until) ? shown : null
}

function show(schedule: ExpressionSchedule, request: ExpressionRequest, now: number): { schedule: ExpressionSchedule; command: ExpressionCommand } {
  if (request.hold === 'release' || request.file === null) return { schedule: { ...schedule, shown: null, pending: null }, command: { file: null } }
  const base = { file: request.file, priority: request.priority, since: now }
  const hold = request.hold
  const shown: Shown = hold === 'sticky'
    ? { ...base, until: null }
    : !hold.followTalk
      ? { ...base, until: now + hold.ms }
      // Already talking (her voice on its way or a line typing): held until she stops.
      : schedule.talking ? { ...base, until: null, talk: 'talking' } : { ...base, until: now + hold.ms, talk: 'waiting' }
  return { schedule: { ...schedule, shown, pending: null }, command: { file: request.file } }
}

/**
 * Lower priority never replaces higher; equal or higher replaces, newest first.
 * A face younger than the minimum hold keeps showing and the newcomer waits (only the strongest, latest one waits).
 */
export function requestExpression(schedule: ExpressionSchedule, request: ExpressionRequest, now: number) {
  const active = current(schedule, now)
  // Releasing only ends a face that waits for a state change.
  if (request.hold === 'release' && (!active || active.until !== null)) return { schedule, command: null }
  // A face she has finished talking through only lingers: a new reply or a tap's face takes over.
  if (active && active.talk !== 'after' && rank[request.priority] < rank[active.priority]) return { schedule, command: null }
  if (schedule.pending && rank[request.priority] < rank[schedule.pending.priority]) return { schedule, command: null }
  if (active && now - active.since < EXPRESSION_MIN_HOLD_MS) return { schedule: { ...schedule, pending: request }, command: null }
  return show(schedule, request, now)
}

/**
 * The screen's talking signal (call screen: her voice playing or on its way, else the typing line — the same source as
 * her mouth). A face that follows talking holds while it is on and fades `SPEECH_AFTER_TALK_MS` after it goes off;
 * talking again within that time holds it again. Other faces keep their own timing.
 */
export function setExpressionTalking(schedule: ExpressionSchedule, talking: boolean, now: number) {
  if (Boolean(schedule.talking) === talking) return { schedule, command: null }
  const next = { ...schedule, talking }
  const active = current(schedule, now)
  if (!active?.talk) return { schedule: next, command: null }
  const shown: Shown = talking
    ? { ...active, until: null, talk: 'talking' }
    : active.talk === 'talking' ? { ...active, until: now + SPEECH_AFTER_TALK_MS, talk: 'after' } : active
  return { schedule: { ...next, shown }, command: null }
}

/** Shows a waiting face once the minimum hold passes, or returns to the default face when a timed face ends. */
export function advanceExpression(schedule: ExpressionSchedule, now: number) {
  const active = current(schedule, now)
  if (schedule.pending && (!active || now - active.since >= EXPRESSION_MIN_HOLD_MS)) {
    const pending = schedule.pending
    if (pending.hold === 'release' && (!active || active.until !== null)) return { schedule: { ...schedule, pending: null }, command: null }
    return show(schedule, pending, now)
  }
  if (schedule.shown && !active) return { schedule: { ...schedule, shown: null }, command: { file: null } }
  return { schedule, command: null }
}

/** When the scheduler next needs to run, or null when nothing is waiting or timed. */
export function nextExpressionDeadline(schedule: ExpressionSchedule) {
  const shown = schedule.shown
  if (!shown) return schedule.pending ? 0 : null
  const times = [shown.until, schedule.pending ? shown.since + EXPRESSION_MIN_HOLD_MS : null].filter((value): value is number => value !== null)
  return times.length ? Math.min(...times) : null
}

/** A break or the end of the session drops faces that were waiting; the face on screen keeps its own timing. */
export function cancelPendingExpression(schedule: ExpressionSchedule): ExpressionSchedule {
  return schedule.pending ? { ...schedule, pending: null } : schedule
}
