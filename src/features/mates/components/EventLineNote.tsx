import { eventNoteLabel, type EventNote } from '../call-event-notes'

/**
 * One of her event lines in the call's chat log (2026-12-01; call-event-notes.ts): a small side bubble under its own
 * label (「먼저 말 걸었어요」 · 「쓰다듬기 반응」…), apart from her replies — no 👍 / 👎 / 신고, no time on hover. It sits
 * inside the log's live region, so it is the one place a screen reader hears it while the chat is open (the dialogue
 * box keeps quiet then, ConnectionPage `stageLineRead`). The label and the name are read first: 「채린 · 먼저 말 걸었어요: …」.
 */
export function EventLineNote({ note, mateName }: { note: EventNote; mateName: string }) {
  return (
    <div className="chat-log-aux" data-kind={note.kind}>
      <span className="chat-log-aux-label" aria-hidden="true">{eventNoteLabel(note.kind)}</span>
      <p className="chat-log-aux-bubble">
        <span className="sr-only">{mateName} · {eventNoteLabel(note.kind)}: </span>
        {note.text}
      </p>
    </div>
  )
}
