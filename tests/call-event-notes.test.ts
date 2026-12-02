import test from 'node:test'
import assert from 'node:assert/strict'
import { addEventNote, EVENT_NOTE_LIMIT, EVENT_NOTE_MATCH_MS, eventLineKind, eventNoteLabel, serverEventNotes, triggerLineKind, visibleEventNotes, type EventNote } from '../src/features/mates/call-event-notes.ts'
import { chatTimeline } from '../src/features/mates/chat-groups.ts'

const note = (id: string, at: number, text: string, patch: Partial<EventNote> = {}): EventNote => ({ id, at, connectionId: '7', kind: 'idle', text, ...patch })

test('event types map to the kinds of line, with their own labels', () => {
  assert.equal(eventLineKind('IDLE_TALK'), 'idle')
  assert.equal(eventLineKind('AWAY'), 'away')
  assert.equal(eventLineKind('RETURN'), 'return')
  assert.equal(eventLineKind('TAP'), 'tap')
  for (const event of ['HEAD_TURN', 'DROWSY', 'PHONE', 'YAWN', 'DISTRACTION_AWAY']) {
    assert.equal(eventLineKind(event), 'distraction', event)
  }
  assert.equal(eventLineKind('SOMETHING_NEW'), 'reaction')
  assert.equal(eventNoteLabel('idle'), '먼저 말 걸었어요')
  assert.equal(eventNoteLabel('tap'), '쓰다듬기 반응')
  assert.equal(eventNoteLabel('distraction'), '집중 알림')
})

test('an empty line is not logged; the log keeps the newest lines', () => {
  assert.deepEqual(addEventNote([], note('a', 1, '   ')), [])
  let notes: EventNote[] = []
  for (let i = 0; i < EVENT_NOTE_LIMIT + 5; i++) notes = addEventNote(notes, note(`n${i}`, i, `line ${i}`))
  assert.equal(notes.length, EVENT_NOTE_LIMIT)
  assert.equal(notes.at(-1)!.id, `n${EVENT_NOTE_LIMIT + 4}`)
  assert.equal(notes[0]!.id, 'n5')
})

test('a call shows its own lines only; the server\'s line of the same kind, words and time takes one over', () => {
  const notes = [note('a', 1000, '뭐해?'), note('b', 2000, '왔네', { connectionId: '8' }), note('c', 3000, '딸기라떼 줄까?', { kind: 'tap' })]
  assert.deepEqual(visibleEventNotes(notes, '7', []).map(n => n.id), ['a', 'c'])
  const server = (id: string, at: number, text: string, patch: Partial<EventNote> = {}): EventNote => ({ id, at, connectionId: '7', kind: 'idle', text, messageId: id, ...patch })
  assert.deepEqual(visibleEventNotes(notes, '7', [server('s1', 1200, ' 뭐해? ')]).map(n => n.id), ['c'])
  // A tap is never stored by the server: even the same words of another kind do not take it over.
  assert.deepEqual(visibleEventNotes(notes, '7', [server('s2', 3000, '딸기라떼 줄까?')]).map(n => n.id), ['a', 'c'])
  // Another kind, another connection, or far apart in time: a different line.
  assert.deepEqual(visibleEventNotes(notes, '7', [server('s3', 1000, '뭐해?', { kind: 'away' })]).map(n => n.id), ['a', 'c'])
  assert.deepEqual(visibleEventNotes(notes, '7', [server('s4', 1000, '뭐해?', { connectionId: '8' })]).map(n => n.id), ['a', 'c'])
  assert.deepEqual(visibleEventNotes(notes, '7', [server('s5', 1000 + EVENT_NOTE_MATCH_MS + 1, '뭐해?')]).map(n => n.id), ['a', 'c'])
  assert.deepEqual(visibleEventNotes(notes, null, []), [])
})

test('the same words said twice stay two lines: each server line takes over one local line, the nearest', () => {
  const notes = [note('a', 1000, '뭐해?'), note('b', 400_000, '뭐해?')]
  const server = (id: string, at: number): EventNote => ({ id, at, connectionId: '7', kind: 'idle', text: '뭐해?', messageId: id })
  assert.deepEqual(visibleEventNotes(notes, '7', [server('s1', 400_500)]).map(n => n.id), ['a'])
  assert.deepEqual(visibleEventNotes(notes, '7', [server('s1', 1100), server('s2', 400_500)]).map(n => n.id), [])
  // One server line cannot take over both local lines.
  assert.deepEqual(visibleEventNotes([note('a', 1000, '뭐해?'), note('b', 1500, '뭐해?')], '7', [server('s1', 1200)]).map(n => n.id), ['b'])
})

test('32 `trigger` lines are the log\'s side bubbles; the second away line is an away line', () => {
  assert.equal(triggerLineKind('GREETING'), 'greeting')
  assert.equal(triggerLineKind('AWAY_2'), 'away')
  assert.equal(eventNoteLabel('greeting'), '먼저 말 걸었어요')
  assert.equal(eventLineKind('GREETING'), 'greeting')
  const lines = [
    { id: 'line:5', sender: 'character', text: '왔어?', createdAt: 10, sessionId: '7', messageId: '5', trigger: 'GREETING' as const },
    { id: 'r1:reply', sender: 'character', text: '그래', createdAt: 20, sessionId: '7' },
    { id: 'line:6', sender: 'user', text: '나', createdAt: 30, sessionId: '7', trigger: 'IDLE' as const },
  ]
  assert.deepEqual(serverEventNotes(lines), [{ id: 'line:5', at: 10, connectionId: '7', kind: 'greeting', text: '왔어?', messageId: '5' }])
})

test('in the log the lines sit between messages by their time, never inside a run', () => {
  const lines = [
    { id: 'm1', sender: 'user' as const, createdAt: 1000 },
    { id: 'm2', sender: 'character' as const, createdAt: 3000 },
  ]
  const items = chatTimeline(lines, [note('a', 2000, '먼저 말 걸기')])
  assert.deepEqual(items.map(item => item.kind), ['divider', 'group', 'note', 'group'])
})
