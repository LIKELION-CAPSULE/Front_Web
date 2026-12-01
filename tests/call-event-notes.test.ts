import test from 'node:test'
import assert from 'node:assert/strict'
import { addEventNote, EVENT_NOTE_LIMIT, eventLineKind, eventNoteLabel, visibleEventNotes, type EventNote } from '../src/features/mates/call-event-notes.ts'
import { chatTimeline } from '../src/features/mates/chat-groups.ts'

const note = (id: string, at: number, text: string, patch: Partial<EventNote> = {}): EventNote => ({ id, at, connectionId: '7', kind: 'idle', text, ...patch })

test('event types map to the kinds of line, with their own labels', () => {
  assert.equal(eventLineKind('IDLE_TALK'), 'idle')
  assert.equal(eventLineKind('AWAY'), 'away')
  assert.equal(eventLineKind('RETURN'), 'return')
  assert.equal(eventLineKind('TAP'), 'tap')
  assert.equal(eventLineKind('SOMETHING_NEW'), 'reaction')
  assert.equal(eventNoteLabel('idle'), '먼저 말 걸었어요')
  assert.equal(eventNoteLabel('tap'), '쓰다듬기 반응')
})

test('an empty line is not logged; the log keeps the newest lines', () => {
  assert.deepEqual(addEventNote([], note('a', 1, '   ')), [])
  let notes: EventNote[] = []
  for (let i = 0; i < EVENT_NOTE_LIMIT + 5; i++) notes = addEventNote(notes, note(`n${i}`, i, `line ${i}`))
  assert.equal(notes.length, EVENT_NOTE_LIMIT)
  assert.equal(notes.at(-1)!.id, `n${EVENT_NOTE_LIMIT + 4}`)
  assert.equal(notes[0]!.id, 'n5')
})

test('a call shows its own lines only, and not one the history already holds as her message', () => {
  const notes = [note('a', 1, '뭐해?'), note('b', 2, '왔네', { connectionId: '8' }), note('c', 3, '딸기라떼 줄까?', { kind: 'tap' })]
  assert.deepEqual(visibleEventNotes(notes, '7', []).map(n => n.id), ['a', 'c'])
  assert.deepEqual(visibleEventNotes(notes, '7', [{ sender: 'character', text: ' 뭐해? ' }, { sender: 'user', text: '딸기라떼 줄까?' }]).map(n => n.id), ['c'])
  assert.deepEqual(visibleEventNotes(notes, null, []), [])
})

test('in the log the lines sit between messages by their time, never inside a run', () => {
  const lines = [
    { id: 'm1', sender: 'user' as const, createdAt: 1000 },
    { id: 'm2', sender: 'character' as const, createdAt: 3000 },
  ]
  const items = chatTimeline(lines, [note('a', 2000, '먼저 말 걸기')])
  assert.deepEqual(items.map(item => item.kind), ['divider', 'group', 'note', 'group'])
})
