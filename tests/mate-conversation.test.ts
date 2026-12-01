import assert from 'node:assert/strict'
import test from 'node:test'
import { chatHistoryWanted, keepConversation, withConversation } from '../src/features/mates/mate-conversation.ts'

// Production bug (review 2026-12-02): 31 `hasConversation: false`, read before the first call, kept 32 blocked for the
// whole SPA session — the earlier calls' server lines, their message ids for 「지우기」 and the rest never came.
const base = { open: true, userId: 7, characterId: '1', hasConversation: false as boolean | undefined, activeConnectionId: null as string | null }

test('32 is not read on 31\'s false with no connection, but always while a connection runs', () => {
  assert.equal(chatHistoryWanted(base), false)
  assert.equal(chatHistoryWanted({ ...base, activeConnectionId: '41' }), true)
  assert.equal(chatHistoryWanted({ ...base, hasConversation: true }), true)
  assert.equal(chatHistoryWanted({ ...base, hasConversation: undefined }), true)
  assert.equal(chatHistoryWanted({ ...base, open: false, activeConnectionId: '41' }), false)
  assert.equal(chatHistoryWanted({ ...base, userId: undefined, activeConnectionId: '41' }), false)
})

test('a started connection or a sent line marks the mate\'s detail as having a conversation', () => {
  const details = { chaerin: { name: '채린', hasConversation: false }, dohyun: { name: '서도현', hasConversation: false } }
  const next = withConversation(details, ['chaerin'])
  assert.equal(next.chaerin!.hasConversation, true)
  assert.equal(next.chaerin!.name, '채린')
  assert.equal(next.dohyun, details.dohyun)
  assert.equal(details.chaerin.hasConversation, false)
  // After the call (no connection): 32 is read again.
  assert.equal(chatHistoryWanted({ ...base, hasConversation: next.chaerin!.hasConversation }), true)
  // Nothing to change: the same object (no re-render).
  assert.equal(withConversation(next, ['chaerin']), next)
  assert.equal(withConversation(details, ['unknown']), details)
})

test('a 31 read sent before the connection started does not take the mark back; with no earlier detail it is as read', () => {
  const loaded = { name: '채린', hasConversation: false }
  assert.equal(keepConversation({ name: '채린', hasConversation: true }, loaded).hasConversation, true)
  assert.equal(keepConversation(undefined, loaded), loaded)
  assert.equal(keepConversation({ name: '채린', hasConversation: false }, loaded), loaded)
  const fresh = { name: '채린', hasConversation: true }
  assert.equal(keepConversation(undefined, fresh), fresh)
})
