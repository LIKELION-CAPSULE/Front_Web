import type { DemoState, FocusTotals } from '../demo/types.ts'
import { normalizeFocusTotals } from '../session/focus.ts'
import { sessionStudySeconds } from '../session/connection-time.ts'

/** What the app state accepts: server patches and camera measurements (the old local session simulator is gone). */
export type ConnectionAction =
  | { type: 'SERVER_SYNC'; patch: Partial<DemoState> }
  /** A line deleted on the server (55): it leaves the app's messages, so the connection cache never lists it again. */
  | { type: 'MESSAGE_REMOVE'; id: string }
  /** 47 대화 초기화: every message of this mate (the running connection's too) leaves the app's messages and the connection cache. */
  | { type: 'MESSAGES_CLEAR'; characterId: string }
  | { type: 'FACE_FOCUS'; sessionId: string; totals: FocusTotals; now: number }

export function betaReducer(state: DemoState, action: ConnectionAction): DemoState {
  if (action.type === 'SERVER_SYNC') return { ...state, ...action.patch }
  if (action.type === 'MESSAGE_REMOVE') return state.messages.some(message => message.id === action.id) ? { ...state, messages: state.messages.filter(message => message.id !== action.id) } : state
  if (action.type === 'MESSAGES_CLEAR') return state.messages.some(message => message.characterId === action.characterId) ? { ...state, messages: state.messages.filter(message => message.characterId !== action.characterId) } : state
  const active = state.activeSession
  if (!active?.serverSession || active.id !== action.sessionId || !Number.isFinite(action.now) || action.now < active.startedAt) return state
  const previous = normalizeFocusTotals(active.focus), next = normalizeFocusTotals(action.totals)
  if (next.observedMs < previous.observedMs || next.focusedMs < previous.focusedMs || next.returns < previous.returns) return state
  const observedMs = Math.min(next.observedMs, Math.max(previous.observedMs, sessionStudySeconds(active, action.now) * 1000))
  const focus = { observedMs, focusedMs: Math.min(observedMs, next.focusedMs), returns: next.returns }
  return previous.observedMs === focus.observedMs && previous.focusedMs === focus.focusedMs && previous.returns === focus.returns ? state : { ...state, activeSession: { ...active, focus } }
}
