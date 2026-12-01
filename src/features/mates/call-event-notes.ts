/*
 * Her event lines in the call's chat log (user feedback 2026-12-01): the line she speaks first (the greeting of 16, 「먼저
 * 말 걸기」: API 18 `IDLE_TALK` → 19), her reaction to the user leaving / coming back (`AWAY` / `RETURN`) and what she says
 * when she is tapped on the stage (mate-tap.ts) showed in the dialogue box only and were gone from the log. They show as the
 * log's own small side bubbles (chat-groups.ts `notes`), apart from her replies.
 *
 * Where they come from (backend #353 · #354, 2026-12-01): the server now stores her first-said lines and returns them in 32
 * with a `trigger` (`GREETING` · `IDLE` · `AWAY` · `AWAY_2` · `RETURN`) and a `messageId`; those are the ones shown for every
 * connection and kept after a reload (`serverEventNotes`). The running call's own lines of the same kinds are put in the log
 * the moment they arrive (16 `greeting.line`, 19), and are taken over by the server's line once 32 is read again, the same
 * words of the same kind and about the same time counting as one (`visibleEventNotes`: nothing twice). A tap is not stored by
 * the server (a fixed line of the front end): it stays this browser's, and a reload drops it.
 */

export type EventLineKind = 'greeting' | 'idle' | 'away' | 'return' | 'tap' | 'distraction' | 'reaction'

/** 32 `trigger` values of a line she said first. Any other string is a plain line (not here). */
export const MATE_TRIGGERS = ['GREETING', 'IDLE', 'AWAY', 'AWAY_2', 'RETURN'] as const
export type MateTrigger = (typeof MATE_TRIGGERS)[number]
export const isMateTrigger = (value: unknown): value is MateTrigger => typeof value === 'string' && (MATE_TRIGGERS as readonly string[]).includes(value)

/** The kind of line a server `trigger` made (the second away reaction is an away reaction). */
export function triggerLineKind(trigger: MateTrigger): EventLineKind {
  switch (trigger) {
    case 'GREETING': return 'greeting'
    case 'IDLE': return 'idle'
    case 'AWAY': case 'AWAY_2': return 'away'
    case 'RETURN': return 'return'
  }
}

export type EventNote = {
  id: string
  /** Time of the line (ms), where the log puts it. */
  at: number
  /** The connection it was said in: a log shows its own call's lines. */
  connectionId: string
  kind: EventLineKind
  text: string
  /** The server's id of the line (32 `messageId`), on a line the server gave: what 「지우기」 (55) deletes. */
  messageId?: string
}

/** The log keeps the newest lines only (a long call with a quiet user would grow it without end). */
export const EVENT_NOTE_LIMIT = 60

/** API 18 event type (or a tap) → the kind of line it made; any other event is a plain `reaction`. */
export function eventLineKind(event: string): EventLineKind {
  switch (event) {
    case 'GREETING': return 'greeting'
    case 'IDLE_TALK': case 'IDLE': return 'idle'
    case 'AWAY': return 'away'
    case 'RETURN': return 'return'
    case 'TAP': return 'tap'
    case 'HEAD_TURN': case 'DROWSY': case 'PHONE': case 'YAWN': case 'DISTRACTION_AWAY': return 'distraction'
    default: return 'reaction'
  }
}

/** The small label over the line. */
export function eventNoteLabel(kind: EventLineKind): string {
  switch (kind) {
    case 'greeting': case 'idle': return '먼저 말 걸었어요'
    case 'away': return '자리 비움 반응'
    case 'return': return '돌아왔을 때 반응'
    case 'tap': return '쓰다듬기 반응'
    case 'distraction': return '집중 알림'
    case 'reaction': return '반응'
  }
}

/** Adds a line (an empty one is not logged), keeping the newest `EVENT_NOTE_LIMIT`. */
export function addEventNote(notes: readonly EventNote[], note: EventNote): EventNote[] {
  if (!note.text.trim()) return [...notes]
  return [...notes, note].slice(-EVENT_NOTE_LIMIT)
}

/** How far apart (ms) the client's time of a line and the server's may be for them to be one line. */
export const EVENT_NOTE_MATCH_MS = 5 * 60_000

type ServerLine = { sender: string; text: string; createdAt?: number; sessionId: string; id: string; messageId?: string; trigger?: MateTrigger }

/** The lines she said first that the server gave in 32 (`trigger` set), as the log's side bubbles, for every connection. */
export function serverEventNotes(messages: readonly ServerLine[]): EventNote[] {
  return messages.flatMap(message => message.sender === 'character' && message.trigger && message.createdAt !== undefined
    ? [{ id: message.id, at: message.createdAt, connectionId: message.sessionId, kind: triggerLineKind(message.trigger), text: message.text, ...(message.messageId ? { messageId: message.messageId } : {}) }]
    : [])
}

/**
 * This call's own lines (arrived live) that the server's lines do not already hold. A server line takes over one local line
 * of the same connection, kind and words, the nearest in time within `EVENT_NOTE_MATCH_MS` — so nothing shows twice after 32
 * is read again, and the same words said twice stay two lines. Lines of other connections come from the server only. A tap
 * has no server line (it is not stored): it always stays.
 */
export function visibleEventNotes(
  notes: readonly EventNote[],
  connectionId: string | null | undefined,
  serverNotes: readonly EventNote[],
): EventNote[] {
  if (!connectionId) return []
  const free = serverNotes.filter(note => note.connectionId === connectionId)
  const own = notes.filter(note => note.connectionId === connectionId)
  const taken = new Set<string>()
  // Pair the closest first, so a later local line does not steal an earlier server line.
  const pairs = own.flatMap(local => free
    .filter(server => server.kind === local.kind && server.text.trim() === local.text.trim() && Math.abs(server.at - local.at) <= EVENT_NOTE_MATCH_MS)
    .map(server => ({ local, server, gap: Math.abs(server.at - local.at) })))
    .sort((a, b) => a.gap - b.gap)
  const usedServer = new Set<string>()
  for (const pair of pairs) {
    if (taken.has(pair.local.id) || usedServer.has(pair.server.id)) continue
    taken.add(pair.local.id)
    usedServer.add(pair.server.id)
  }
  return own.filter(note => !taken.has(note.id))
}

/**
 * The ids of this call's live lines a server line took over (`visibleEventNotes` hides them while it holds them): deleting the
 * server's line must delete these too, or the live copy of the same words would show again in its place.
 */
export function takenOverNotes(notes: readonly EventNote[], serverNote: EventNote): string[] {
  const visible = new Set(visibleEventNotes(notes, serverNote.connectionId, [serverNote]).map(note => note.id))
  return notes.filter(note => note.connectionId === serverNote.connectionId && !visible.has(note.id)).map(note => note.id)
}
