import type { MateReactionState } from '../auth/login-backgrounds/desktop/desktop-config.ts'
import { BRAND_MATE_ID, byMate, type MateLineKey } from './mate-registry.ts'

/**
 * Front-end lines a mate says on its own (preview bubbles, the home hero, the local mock's reactions). Each mate keeps
 * its own lines (the registry's `lines`, mate-registry.ts) so one mate's voice never shows on another. The brand mate
 * 채린 also keeps the login screen's table (`DEFAULT_REACTION_LINES`) for the login-only states. A state a mate has no
 * line for shows no bubble. Conversation lines come from the server persona; these are only the fixed ones.
 */
export type { MateLineKey }

export const MATE_LINES: Readonly<Record<string, Readonly<Record<MateLineKey, string>>>> = byMate(mate => mate.lines)

export function mateLine(mateId: string | undefined, key: MateLineKey): string | null {
  return (mateId && MATE_LINES[mateId]?.[key]) || null
}

/** Preview / home-hero reaction states → a mate's own lines (greet, the long-idle nudge). */
const STATE_LINES: Partial<Record<MateReactionState, MateLineKey>> = { greet: 'greet', idleLong: 'quiet' }

/**
 * The bubble line for a preview reaction: a mate's own line for greet and the long-idle nudge. Otherwise the brand mate
 * 채린 (and unknown mates) use the shared table (`sharedLine`, the login screen's `getDefaultLineForState`, written for her);
 * other mates show no bubble rather than her lines.
 */
export function mateLineForState(mateId: string | undefined, state: MateReactionState, sharedLine: (state: MateReactionState) => string | null): string | null {
  const key = STATE_LINES[state]
  if (mateId && MATE_LINES[mateId] && key) return mateLine(mateId, key)
  if (!mateId || mateId === BRAND_MATE_ID || !MATE_LINES[mateId]) return sharedLine(state)
  return null
}
