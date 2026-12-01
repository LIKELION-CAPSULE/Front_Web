import test from 'node:test'
import assert from 'node:assert/strict'
import { LocalBetaStore } from '../src/features/local-demo/store.ts'
import { chatMessage, mergeChatHistory } from '../src/features/mates/chat-room.ts'
import { serverEventNotes } from '../src/features/mates/call-event-notes.ts'

test('mock: lines she said first stay out of the app messages (snapshot), so a reload does not show the greeting twice', () => {
  const store = new LocalBetaStore(null)
  const at = Date.now()
  store.data.messages.push(
    { id: 'local-greeting-992001', sessionId: '992001', characterId: '4', sender: 'character', text: '왔냐', voice: false, delivery: 'confirmed', createdAt: at, trigger: 'GREETING' },
    { id: 'local-user-r1', requestId: 'r1', sessionId: '992001', characterId: '4', sender: 'user', text: '졸려', voice: false, delivery: 'confirmed', createdAt: at + 1 },
  )
  const { messages } = store.snapshot()
  assert.equal(messages.some(message => message.trigger), false, 'no first-said line in the snapshot')
  assert.equal(messages.some(message => message.id === 'local-user-r1'), true, 'the conversation stays')
  // With the 32 line (what the mock lists) and this snapshot: one greeting note.
  const history = [chatMessage({ trigger: 'GREETING', messageId: 5001, sender: 'MATE', content: '왔냐', createdAt: new Date(at).toISOString(), connectionId: 992001 }, '4')]
  assert.equal(serverEventNotes(mergeChatHistory(history, messages.filter(message => message.characterId === '4'), '992001', true)).length, 1)
  // The store itself still keeps the line for 32.
  assert.equal(store.data.messages.some(message => message.trigger === 'GREETING'), true)
})
