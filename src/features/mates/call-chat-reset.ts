import { ApiError } from '../../shared/api/client.ts'
import type { EventNote } from './call-event-notes.ts'

/**
 * 「대화 초기화」 in the call screen's chat panel (2026-12-02, backend #404 · #405): 47 `POST /mates/{mateId}/conversation/reset`
 * is allowed during a connection now. The server hides the messages, clears the recaps and memories and this connection's
 * dialogue state, so the next reply (20 · 28) and her own lines (19) are made without the earlier talk; the connection's
 * scene, background and outfit stay, and so do intimacy, unlocks and credits (22 `messageCount` still counts the hidden turns).
 * An older server still answers 409 `CONNECTION_IN_PROGRESS`: the chat stays as it was and says so.
 */

export const CALL_RESET_REPLY_BLOCK = '답장을 받는 중에는 초기화할 수 없어요'
export const CALL_RESET_ENDING_BLOCK = '통화를 끝내는 중에는 초기화할 수 없어요'
/** An older backend (47 refused during a connection): nothing changed in the chat. */
export const CALL_RESET_IN_CONNECTION_MESSAGE = '통화를 끝낸 뒤 초기화할 수 있어요'
/** Said (status) once the chat was emptied. */
export const CALL_RESET_DONE = '대화를 처음부터 시작해요'
/** A reset refused by this app before any request: a reply is on its way (the server would not know yet). */
export const REPLY_IN_PROGRESS_CODE = 'REPLY_IN_PROGRESS'

/** `usePushToTalk` statuses that hold a sentence on its way (heard, being finished or sent): not `idle` and not `unsent` (failed, retry is the user's). */
const TALK_BUSY = new Set(['listening', 'finishing', 'confirm', 'sending'])

/**
 * Why 「대화 초기화」 cannot be used right now (the tooltip and `aria-disabled` text), or null. A reply is on its way from the
 * send until `done` of its text stream (`sending`), and while 누르고 말하기 listens or sends the recognised sentence. A voice
 * still playing after `done` does not count.
 */
export function callResetBlockedReason(input: { sending: boolean; talkStatus: string; finishing: boolean; ending: boolean }): string | null {
  if (input.sending || TALK_BUSY.has(input.talkStatus)) return CALL_RESET_REPLY_BLOCK
  if (input.finishing || input.ending) return CALL_RESET_ENDING_BLOCK
  return null
}

/** 47's 409 from a server that still refuses during a connection (the code, or a bare 409), not this app's own reply guard. */
export function isCallResetRefused(reason: unknown): boolean {
  return reason instanceof ApiError && reason.status === 409 && reason.code !== REPLY_IN_PROGRESS_CODE
}

/** The failure line of the chat panel's reset dialog. */
export function callResetErrorMessage(reason: unknown): string {
  if (isCallResetRefused(reason)) return CALL_RESET_IN_CONNECTION_MESSAGE
  return reason instanceof Error && reason.message ? reason.message : '대화를 초기화하지 못했어요. 다시 시도해 주세요.'
}

/**
 * What the call screen itself holds of the talk once a reset went through (the rest — the app's messages, the connection
 * cache, the 32 history and the 31 detail — is `resetMateConversation`'s): her event lines (greeting, 먼저 말 걸기, reactions,
 * taps) and the dialogue box's line. A new `id` lets the box drop a line of the same words.
 */
export function clearedCallChat(speech: { id: number }): { eventNotes: EventNote[]; speech: { id: number; at: number; text: string } } {
  return { eventNotes: [], speech: { id: speech.id + 1, at: 0, text: '' } }
}
