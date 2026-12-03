import { DAILY_LIMIT_COPY } from './credit-notice.ts'

/**
 * The call's chat box, one rule for the call screen's and the PIP window's (2026-12-03): both send through the call's
 * `send`, so they are closed together and say the same words.
 */

/** Typing goes on, sending waits: her reply on its way, her line still typing, the call ending, the chat being reset, or 기본 모드 used up for today. */
export function callChatClosed({ sending, speaking, finishing, resetting, dailyCapped }: {
  sending: boolean
  speaking: boolean
  finishing: boolean
  resetting: boolean
  dailyCapped: boolean
}) {
  return sending || speaking || finishing || resetting || dailyCapped
}

export type CallChatNotice = { key: string; text: string; tone: 'info' | 'error' }

/**
 * What the call screen says about the chat, for a window that shows one thing at a time (the PIP window): short of
 * credits (the 3-second notice, credit-gate.ts), the line that did not go (the chat's error), or 기본 모드 used up for
 * today (429 DAILY_CHAT_LIMIT).
 */
export function callChatNotice({ credit, error, dailyCapped }: {
  credit: { key: number; text: string } | null
  error: string
  dailyCapped: boolean
}): CallChatNotice | null {
  if (credit) return { key: `credit:${credit.key}`, text: credit.text, tone: 'info' }
  if (error) return { key: `error:${error}`, text: error, tone: 'error' }
  if (dailyCapped) return { key: 'daily', text: `${DAILY_LIMIT_COPY.title}. ${DAILY_LIMIT_COPY.body}`, tone: 'info' }
  return null
}
