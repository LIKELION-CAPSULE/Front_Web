/*
 * Her event lines in the call's chat log (user feedback 2026-12-01): the line she speaks first (「먼저 말 걸기」, API 18
 * `IDLE_TALK` → 19), her reaction to the user leaving / coming back (`AWAY` / `RETURN`) and what she says when she is
 * tapped on the stage (mate-tap.ts) showed in the dialogue box only and were gone from the log. They are kept here as
 * the log's own small lines (chat-groups.ts `notes`), apart from the server's messages: nothing is sent or stored, and
 * after a reload the log shows what the server gives (32).
 */

export type EventLineKind = 'idle' | 'away' | 'return' | 'tap' | 'reaction'

export type EventNote = {
  id: string
  /** Time of the line (ms), where the log puts it. */
  at: number
  /** The connection it was said in: a log shows its own call's lines. */
  connectionId: string
  kind: EventLineKind
  text: string
}

/** The log keeps the newest lines only (a long call with a quiet user would grow it without end). */
export const EVENT_NOTE_LIMIT = 60

/** API 18 event type (or a tap) → the kind of line it made; any other event is a plain `reaction`. */
export function eventLineKind(event: string): EventLineKind {
  switch (event) {
    case 'IDLE_TALK': case 'IDLE': return 'idle'
    case 'AWAY': return 'away'
    case 'RETURN': return 'return'
    case 'TAP': return 'tap'
    default: return 'reaction'
  }
}

/** The small label over the line. */
export function eventNoteLabel(kind: EventLineKind): string {
  switch (kind) {
    case 'idle': return '먼저 말 걸었어요'
    case 'away': return '자리 비움 반응'
    case 'return': return '돌아왔을 때 반응'
    case 'tap': return '쓰다듬기 반응'
    case 'reaction': return '반응'
  }
}

/** Adds a line (an empty one is not logged), keeping the newest `EVENT_NOTE_LIMIT`. */
export function addEventNote(notes: readonly EventNote[], note: EventNote): EventNote[] {
  if (!note.text.trim()) return [...notes]
  return [...notes, note].slice(-EVENT_NOTE_LIMIT)
}

/**
 * The lines this call's log shows: its own connection's, and none that the history already holds as a message of hers (if
 * the server stores her event lines, the same words come back as a bubble: one of the two is enough).
 */
export function visibleEventNotes(
  notes: readonly EventNote[],
  connectionId: string | null | undefined,
  messages: readonly { sender: string; text: string }[],
): EventNote[] {
  if (!connectionId) return []
  const said = new Set(messages.filter(message => message.sender === 'character').map(message => message.text.trim()))
  return notes.filter(note => note.connectionId === connectionId && !said.has(note.text.trim()))
}
