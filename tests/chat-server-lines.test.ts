import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { ApiError } from '../src/shared/api/client.ts'
import type { ChatMessage } from '../src/shared/api/types.ts'
import {
  chatMessage, chatRoomSnapshot, deleteChatLine, forgetAllChatRooms, loadLatestChat, markChatLineRemoved, mergeChatHistory, restoreChatLine,
} from '../src/features/mates/chat-room.ts'
import { serverEventNotes, takenOverNotes, visibleEventNotes, type EventNote } from '../src/features/mates/call-event-notes.ts'
import { LocalBetaStore, LOCAL_CHARACTER_ID } from '../src/features/local-demo/store.ts'
import type { Message } from '../src/features/demo/types.ts'
import { emptyState } from '../src/features/backend/adapters.ts'
import { betaReducer } from '../src/features/backend/beta-reducer.ts'
import { readConnectionCache, writeConnectionCache } from '../src/features/backend/connection-cache.ts'

const at = (ms: number) => new Date(1_700_000_000_000 + ms).toISOString()
const line = (patch: ChatMessage): ChatMessage => ({ sender: 'MATE', content: '안녕', createdAt: at(0), connectionId: 70, ...patch })

test('32 `messageId` is kept as a string (a number or a string); a missing or broken one is dropped', () => {
  assert.equal(chatMessage(line({ requestId: 'r1', messageId: 123 }), '4').messageId, '123')
  assert.equal(chatMessage(line({ requestId: 'r1', messageId: ' 9007 ' }), '4').messageId, '9007')
  assert.equal(chatMessage(line({ requestId: 'r1', messageId: 0 }), '4').messageId, undefined)
  assert.equal(chatMessage(line({ requestId: 'r1', messageId: null }), '4').messageId, undefined)
  assert.equal(chatMessage(line({ requestId: 'r1' }), '4').messageId, undefined)
  // A plain line keeps its `requestId:reply` id, so this browser's copy still matches it.
  assert.equal(chatMessage(line({ requestId: 'r1', messageId: 5 }), '4').id, 'r1:reply')
})

test('a line she said first: a known `trigger` is its own line, with or without a requestId', () => {
  for (const trigger of ['GREETING', 'IDLE', 'AWAY', 'AWAY_2', 'RETURN'] as const) {
    const message = chatMessage(line({ trigger, messageId: 31 }), '4')
    assert.equal(message.trigger, trigger)
    assert.equal(message.id, 'line:31')
    assert.equal(message.requestId, undefined)
    assert.equal(message.rating, null)
  }
  // With a requestId too: still the line's own id, never rated.
  const both = chatMessage(line({ trigger: 'IDLE', messageId: 32, requestId: 'r9', rating: 'UP' }), '4')
  assert.deepEqual([both.id, both.requestId, both.rating], ['line:32', 'r9', null])
  // No id of any kind: the page fails like any malformed item.
  assert.throws(() => chatMessage(line({ trigger: 'GREETING' }), '4'), { status: 502 })
})

test('an unknown trigger string, or a trigger on the user\'s line, is a plain line', () => {
  const unknown = chatMessage(line({ trigger: 'SOMETHING_NEW', requestId: 'r2', messageId: 8, rating: 'DOWN' }), '4')
  assert.equal(unknown.trigger, undefined)
  assert.deepEqual([unknown.id, unknown.rating], ['r2:reply', 'DOWN'])
  assert.throws(() => chatMessage(line({ trigger: 'SOMETHING_NEW', messageId: 8 }), '4'), { status: 502 })
  const user = chatMessage({ sender: 'USER', content: '나', createdAt: at(0), connectionId: 70, requestId: 'r3', trigger: 'IDLE' }, '4')
  assert.equal(user.trigger, undefined)
  assert.equal(user.id, 'r3:user')
})

test('this browser\'s copy of a line takes the server\'s messageId, so it can be deleted too', () => {
  const history = [chatMessage(line({ requestId: 'r1', messageId: 41 }), '4')]
  const local: Message[] = [{ id: 'r1:reply', requestId: 'r1', sessionId: '70', characterId: '4', sender: 'character', text: '안녕', voice: false, delivery: 'confirmed', createdAt: 0 }]
  const merged = mergeChatHistory(history, local, '70', true)
  assert.equal(merged.length, 1)
  assert.equal(merged[0]!.messageId, '41')
  const carrying = { ...local[0]!, messageId: '41' }
  assert.equal(mergeChatHistory(history, [carrying], '70', true)[0], carrying, 'already carrying it: the same copy')
})

test('live lines give way to the server\'s once it holds them: nothing twice after a re-read', () => {
  const live: EventNote[] = [
    { id: 'event:70:1', at: 1_700_000_000_000, connectionId: '70', kind: 'greeting', text: '왔어?' },
    { id: 'event:70:2', at: 1_700_000_060_000, connectionId: '70', kind: 'idle', text: '뭐해?' },
    { id: 'event:70:3', at: 1_700_000_090_000, connectionId: '70', kind: 'tap', text: '왜 눌러' },
  ]
  const before = chatMessage(line({ trigger: 'GREETING', messageId: 1, content: '왔어?', createdAt: at(1500) }), '4')
  const after = [before, chatMessage(line({ trigger: 'IDLE', messageId: 2, content: '뭐해?', createdAt: at(61_000) }), '4')]
  const shown = (history: Message[]) => {
    const server = serverEventNotes(history)
    return [...server, ...visibleEventNotes(live, '70', server)].map(note => note.text)
  }
  assert.deepEqual(shown([]), ['왔어?', '뭐해?', '왜 눌러'], 'before the server holds them: the live lines')
  assert.deepEqual(shown([before]), ['왔어?', '뭐해?', '왜 눌러'], 'the greeting is the server\'s now, the others still live')
  assert.deepEqual(shown(after), ['왔어?', '뭐해?', '왜 눌러'], 'both are the server\'s; only the tap is left of the live ones')
  assert.equal(visibleEventNotes(live, '70', serverEventNotes(after)).length, 1)
})

test('deleting a server line also takes the live copy it replaced: it does not show again in its place', () => {
  const live: EventNote[] = [
    { id: 'event:70:1', at: 1_700_000_000_000, connectionId: '70', kind: 'greeting', text: '왔어?' },
    { id: 'event:70:2', at: 1_700_000_060_000, connectionId: '70', kind: 'idle', text: '뭐해?' },
    { id: 'event:71:1', at: 1_700_000_000_000, connectionId: '71', kind: 'greeting', text: '왔어?' },
  ]
  const greeting = serverEventNotes([chatMessage(line({ trigger: 'GREETING', messageId: 1, content: '왔어?', createdAt: at(500) }), '4')])[0]!
  assert.deepEqual(takenOverNotes(live, greeting), ['event:70:1'])
  // After the live copy is dropped along with the server's line, nothing is left of it in the log.
  const left = live.filter(note => !takenOverNotes(live, greeting).includes(note.id))
  assert.deepEqual(visibleEventNotes(left, '70', []).map(note => note.id), ['event:70:2'])
  // A server line that took nothing over (another call's, or a different time) takes nothing.
  const alone = serverEventNotes([chatMessage(line({ trigger: 'RETURN', messageId: 3, content: '왔네', createdAt: at(0) }), '4')])[0]!
  assert.deepEqual(takenOverNotes(live, alone), [])
})

test('delete: out of the list at once; done and gone stay out, any other failure brings it back', async () => {
  forgetAllChatRooms()
  const target = { id: 'r1:reply', messageId: '41' }
  const removed = () => chatRoomSnapshot(7, '4').removed.has('r1:reply')
  let during: boolean | null = null
  assert.equal(await deleteChatLine(7, '4', target, async messageId => { during = removed(); assert.equal(messageId, '41') }), 'deleted')
  assert.equal(during, true, 'removed before the request answers')
  assert.equal(removed(), true)
  restoreChatLine(7, '4', 'r1:reply')
  // 404 (already gone, someone else\'s): treated as gone, stays out.
  assert.equal(await deleteChatLine(7, '4', target, async () => { throw new ApiError('없어요', 404, 'MESSAGE_NOT_FOUND') }), 'gone')
  assert.equal(removed(), true)
  restoreChatLine(7, '4', 'r1:reply')
  // A server or network failure: back in the list.
  assert.equal(await deleteChatLine(7, '4', target, async () => { throw new ApiError('실패', 503) }), 'failed')
  assert.equal(removed(), false)
  assert.equal(await deleteChatLine(7, '4', target, async () => { throw new Error('offline') }), 'failed')
  assert.equal(removed(), false)
  // Restoring a line that was never removed changes nothing; marking twice is one entry.
  restoreChatLine(7, '4', 'never')
  markChatLineRemoved(7, '4', 'x'); markChatLineRemoved(7, '4', 'x')
  assert.equal(chatRoomSnapshot(7, '4').removed.size, 1)
  forgetAllChatRooms()
  assert.equal(chatRoomSnapshot(7, '4').removed.size, 0)
})

test('delete: the line also leaves the app messages and the connection cache, so resuming the connection does not bring it back', async () => {
  forgetAllChatRooms()
  const values = new Map<string, string>()
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
  const mine = (id: string, requestId: string, sender: 'user' | 'character', text: string): Message =>
    ({ id, requestId, sessionId: '70', characterId: '4', sender, text, voice: false, delivery: 'confirmed', createdAt: 1_700_000_000_000 })
  let state = { ...emptyState(), messages: [mine('r1:user', 'r1', 'user', '질문'), mine('r1:reply', 'r1', 'character', '답'), mine('r2:reply', 'r2', 'character', '남는 줄')] }
  const dispatch = (id: string) => { state = betaReducer(state, { type: 'MESSAGE_REMOVE', id }) }
  const target = { id: 'r1:reply', messageId: '41' }
  let during = true
  assert.equal(await deleteChatLine(7, '4', target, async () => { during = state.messages.some(message => message.id === 'r1:reply') }, dispatch), 'deleted')
  assert.equal(during, true, 'the copy stays until the delete is done (only the removed set hides it meanwhile)')
  assert.deepEqual(state.messages.map(message => message.id), ['r1:user', 'r2:reply'])
  // Reload: the cache is written, read back by a fresh page; the server (32) no longer lists the deleted line.
  writeConnectionCache(storage, 7, state)
  const cached = readConnectionCache(storage, 7)
  assert.deepEqual(cached.messages.map(message => message.id), ['r1:user', 'r2:reply'])
  forgetAllChatRooms()
  await loadLatestChat(7, '4', async () => ({ messages: [
    { requestId: 'r2', messageId: 42, sender: 'MATE', content: '남는 줄', createdAt: at(0), connectionId: 70 },
    { requestId: 'r1', sender: 'USER', content: '질문', createdAt: at(0), connectionId: 70 },
  ], nextCursor: null }))
  const room = chatRoomSnapshot(7, '4')
  const resumed = mergeChatHistory(room.messages, cached.messages, '70', room.loaded, room.readAt).filter(message => !room.removed.has(message.id))
  assert.equal(resumed.some(message => message.id === 'r1:reply'), false, 'resuming connection 70 does not bring it back')
  assert.deepEqual(resumed.map(message => message.id).sort(), ['r1:user', 'r2:reply'])
  // Without `forget` (the old path) the cached copy of the running connection would have come back.
  const old = mergeChatHistory(room.messages, [mine('r1:reply', 'r1', 'character', '답'), ...cached.messages], '70', room.loaded, room.readAt)
  assert.equal(old.some(message => message.id === 'r1:reply'), true)
  // 404 (already gone) takes it out too; a failed delete keeps it.
  state = { ...state, messages: [...state.messages, mine('r3:reply', 'r3', 'character', 'x')] }
  assert.equal(await deleteChatLine(7, '4', { id: 'r3:reply', messageId: '43' }, async () => { throw new ApiError('없어요', 404, 'MESSAGE_NOT_FOUND') }, dispatch), 'gone')
  assert.equal(state.messages.some(message => message.id === 'r3:reply'), false)
  state = { ...state, messages: [...state.messages, mine('r4:reply', 'r4', 'character', 'y')] }
  assert.equal(await deleteChatLine(7, '4', { id: 'r4:reply', messageId: '44' }, async () => { throw new ApiError('실패', 503) }, dispatch), 'failed')
  assert.equal(state.messages.some(message => message.id === 'r4:reply'), true)
  // Removing an id that is not there leaves the same state object.
  const same = state
  dispatch('nope')
  assert.equal(state, same)
  forgetAllChatRooms()
})

test('a re-read does not bring a line back that is being deleted', async () => {
  forgetAllChatRooms()
  const server = [chatMessage(line({ requestId: 'r1', messageId: 41 }), '4')]
  await loadLatestChat(7, '4', async () => ({ messages: [{ requestId: 'r1', messageId: 41, sender: 'MATE', content: '안녕', createdAt: at(0), connectionId: 70 }], nextCursor: null }))
  markChatLineRemoved(7, '4', 'r1:reply')
  const room = chatRoomSnapshot(7, '4')
  assert.equal(room.messages.length, 1, 'the history still has it (the server has not answered)')
  assert.equal(room.removed.has(server[0]!.id), true, 'the list filters it by the removed set')
  forgetAllChatRooms()
})

test('mock 32 · 55: the lines carry ids and triggers, delete is 204 (twice too) and 404 for an unknown id', async () => {
  const viteServer = await createServer({ configFile: false, envDir: false, logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, watch: null }, resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } } })
  try {
    const { createLocalTransport } = await viteServer.ssrLoadModule('/src/features/local-demo/transport.ts') as typeof import('../src/features/local-demo/transport.ts')
    const store = new LocalBetaStore(null)
    const fetch = createLocalTransport(store, async () => new Response('asset'), 'http://local.test')
    const call = (path: string, init: { method?: string; body?: object } = {}) =>
      fetch(`http://local.test/api/backend${path}`, { method: init.method ?? (init.body ? 'POST' : 'GET'), ...(init.body ? { body: JSON.stringify(init.body) } : {}) })
    const start = await (await call('/connections', { body: { mateId: LOCAL_CHARACTER_ID } })).json()
    assert.equal(typeof start.data.greeting.line, 'string', '16 carries her first words')
    const connectionId = start.data.connectionId
    const event = await (await call(`/connections/${connectionId}/events`, { body: { type: 'IDLE_TALK', occurredAt: new Date().toISOString() } })).json()
    await call(`/connections/${connectionId}/events/${event.data.eventId}/reaction`, { body: { requestId: 'req-idle' } })
    const read = async () => (await (await call(`/mates/${LOCAL_CHARACTER_ID}/messages`)).json()).data.messages as ChatMessage[]
    const lines = await read()
    const greeting = lines.find(item => item.trigger === 'GREETING')!, idle = lines.find(item => item.trigger === 'IDLE')!
    assert.ok(greeting && idle, 'both first-said lines come back from 32 after the call started')
    assert.equal(greeting.requestId, undefined)
    assert.equal(typeof greeting.messageId, 'number')
    const second = await call(`/mates/${LOCAL_CHARACTER_ID}/messages/${idle.messageId}`, { method: 'DELETE' })
    assert.equal(second.status, 204)
    assert.deepEqual((await read()).map(item => item.messageId), lines.filter(item => item.messageId !== idle.messageId).map(item => item.messageId))
    assert.equal((await call(`/mates/${LOCAL_CHARACTER_ID}/messages/${idle.messageId}`, { method: 'DELETE' })).status, 204, 'an already deleted line is 204 too')
    const unknown = await call(`/mates/${LOCAL_CHARACTER_ID}/messages/999999`, { method: 'DELETE' })
    assert.equal(unknown.status, 404)
    assert.equal((await unknown.json()).code, 'MESSAGE_NOT_FOUND')
  } finally { await viteServer.close() }
})
