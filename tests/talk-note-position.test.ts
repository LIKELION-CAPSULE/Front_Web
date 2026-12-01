import test from 'node:test'
import assert from 'node:assert/strict'
import { talkNoteCenter, TALK_NOTE_EDGE } from '../src/features/mates/talk-note-position.ts'

test('the note stays centred on the pressed button when it fits', () => {
  assert.equal(talkNoteCenter(1150, 123, 1920), 1150)
  assert.equal(talkNoteCenter(960, 320, 1920), 960)
})

test('near the right edge the note is pulled inward by the edge margin', () => {
  assert.equal(talkNoteCenter(1900, 200, 1920), 1920 - TALK_NOTE_EDGE - 100)
  assert.equal(talkNoteCenter(1919, 300, 1920), 1920 - TALK_NOTE_EDGE - 150)
})

test('near the left edge the note is pulled inward too (390px phone, button at 40)', () => {
  assert.equal(talkNoteCenter(40, 200, 390), TALK_NOTE_EDGE + 100)
  assert.equal(talkNoteCenter(300, 200, 390), 282)
})

test('a window narrower than the note centres it', () => {
  assert.equal(talkNoteCenter(50, 400, 380), 190)
})
