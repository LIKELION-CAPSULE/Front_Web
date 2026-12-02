import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { ApiError } from '../src/shared/api/client.ts'
import { betaReducer } from '../src/features/backend/beta-reducer.ts'
import { chatRoomGeneration, chatRoomSnapshot, forgetChatRoom, loadLatestChat } from '../src/features/mates/chat-room.ts'
import { addEventNote, serverEventNotes, visibleEventNotes } from '../src/features/mates/call-event-notes.ts'
import {
  CALL_RESET_DONE, CALL_RESET_ENDING_BLOCK, CALL_RESET_IN_CONNECTION_MESSAGE, CALL_RESET_REPLY_BLOCK, REPLY_IN_PROGRESS_CODE,
  callResetBlockedReason, callResetErrorMessage, clearedCallChat, isCallResetRefused,
} from '../src/features/mates/call-chat-reset.ts'
import { isMateResetBlocked } from '../src/features/mates/mate-contract.ts'
import { LocalBetaStore, LOCAL_CHARACTER_ID } from '../src/features/local-demo/store.ts'
import type { DemoState } from '../src/features/demo/types.ts'

const idle = { sending: false, talkStatus: 'idle', finishing: false, ending: false }

test('the chat panel reset is disabled from the send until done, and while 누르고 말하기 listens or sends', () => {
  assert.equal(callResetBlockedReason(idle), null)
  // The text stream is on its way (send → `done`): the reason is the one the tooltip and aria text say.
  assert.equal(callResetBlockedReason({ ...idle, sending: true }), CALL_RESET_REPLY_BLOCK)
  assert.equal(CALL_RESET_REPLY_BLOCK, '답장을 받는 중에는 초기화할 수 없어요')
  // The recognised sentence: listening, being finished, waiting for the send, sending.
  for (const talkStatus of ['listening', 'finishing', 'confirm', 'sending']) assert.equal(callResetBlockedReason({ ...idle, talkStatus }), CALL_RESET_REPLY_BLOCK, talkStatus)
  // Nothing on its way: an unsent sentence (failed) and idle do not block. A voice still playing after `done` is not an input at all.
  for (const talkStatus of ['idle', 'unsent']) assert.equal(callResetBlockedReason({ ...idle, talkStatus }), null, talkStatus)
  // Hanging up has its own reason; a reply on its way says its own first.
  assert.equal(callResetBlockedReason({ ...idle, finishing: true }), CALL_RESET_ENDING_BLOCK)
  assert.equal(callResetBlockedReason({ ...idle, ending: true }), CALL_RESET_ENDING_BLOCK)
  assert.equal(callResetBlockedReason({ ...idle, ending: true, sending: true }), CALL_RESET_REPLY_BLOCK)
})

test('an older server still answers 409 CONNECTION_IN_PROGRESS → 「통화를 끝낸 뒤 초기화할 수 있어요」; this app\'s own reply guard is not that', () => {
  const refused = new ApiError('지금 이 메이트와 연결 중이에요.', 409, 'CONNECTION_IN_PROGRESS')
  assert.equal(isCallResetRefused(refused), true)
  assert.equal(callResetErrorMessage(refused), CALL_RESET_IN_CONNECTION_MESSAGE)
  assert.equal(CALL_RESET_IN_CONNECTION_MESSAGE, '통화를 끝낸 뒤 초기화할 수 있어요')
  assert.equal(isCallResetRefused(new ApiError('conflict', 409)), true, 'a bare 409 is the same conflict')
  const guard = new ApiError(CALL_RESET_REPLY_BLOCK, 409, REPLY_IN_PROGRESS_CODE)
  assert.equal(isCallResetRefused(guard), false)
  assert.equal(isMateResetBlocked(guard), false, '내 메이트 shows the guard\'s own words, not 「연결 중」')
  assert.equal(callResetErrorMessage(guard), CALL_RESET_REPLY_BLOCK)
  assert.equal(callResetErrorMessage(new ApiError('서버 오류', 500)), '서버 오류')
  assert.equal(callResetErrorMessage('boom'), '대화를 초기화하지 못했어요. 다시 시도해 주세요.')
  assert.equal(CALL_RESET_DONE, '대화를 처음부터 시작해요')
})

const line = (id: string, characterId: string, sessionId: string) => ({ id, requestId: id, sessionId, characterId, sender: 'user' as const, text: id, voice: false, createdAt: 1, delivery: 'confirmed' as const })

test('success clears every source of the chat: app messages (the running connection\'s too), 32 history, event notes and the dialogue line', async () => {
  // The app's messages (and so the connection cache, which is written from them): only this mate's go.
  const state = { messages: [line('a', '1', '7'), line('b', '1', '8'), line('c', '2', '7')] } as unknown as DemoState
  const cleared = betaReducer(state, { type: 'MESSAGES_CLEAR', characterId: '1' })
  assert.deepEqual(cleared.messages.map(message => message.id), ['c'])
  assert.equal(betaReducer(cleared, { type: 'MESSAGES_CLEAR', characterId: '1' }), cleared, 'nothing left: the same state')
  // The 32 history: forgotten (generation moves, a read on its way is dropped).
  const item = { messageId: 11, trigger: null, requestId: 'r1', sender: 'USER', content: '안녕', inputType: 'TEXT', rating: null, createdAt: new Date(1000).toISOString(), connectionId: 7 }
  const trigger = { messageId: 12, trigger: 'GREETING', sender: 'MATE', content: '왔어?', inputType: null, rating: null, createdAt: new Date(2000).toISOString(), connectionId: 7 }
  await loadLatestChat(5, '1', async () => ({ messages: [item, trigger], nextCursor: null }) as never)
  assert.equal(chatRoomSnapshot(5, '1').messages.length, 2)
  assert.equal(serverEventNotes(chatRoomSnapshot(5, '1').messages).length, 1, 'the greeting is a server trigger line')
  const before = chatRoomGeneration(5, '1')
  let late!: (value: never) => void
  const slow = loadLatestChat(5, '1', () => new Promise(resolve => { late = resolve as never }))
  forgetChatRoom(5, '1')
  assert.notEqual(chatRoomGeneration(5, '1'), before)
  assert.deepEqual([chatRoomSnapshot(5, '1').messages, chatRoomSnapshot(5, '1').loaded], [[], false])
  late({ messages: [item], nextCursor: null } as never)
  await slow
  assert.deepEqual(chatRoomSnapshot(5, '1').messages, [], 'an answer of the forgotten generation is dropped')
  // The page's own: event / greeting notes and the dialogue box's line.
  const notes = addEventNote([], { id: 'e1', at: 1, connectionId: '7', kind: 'greeting', text: '왔어?' })
  assert.equal(visibleEventNotes(notes, '7', []).length, 1)
  const after = clearedCallChat({ id: 4 })
  assert.deepEqual(visibleEventNotes(after.eventNotes, '7', []), [])
  assert.deepEqual(after.speech, { id: 5, at: 0, text: '' })
})

test('local transport: 47 is allowed during a connection (the lines go, the connection stays); QA can answer it as an older server', async () => {
  const server = await createServer({ configFile: false, envDir: false, logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, watch: null }, resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } } })
  const session = new Map<string, string>()
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: { getItem: (key: string) => session.get(key) ?? null } })
  try {
    const { createLocalTransport } = await server.ssrLoadModule('/src/features/local-demo/transport.ts') as typeof import('../src/features/local-demo/transport.ts')
    const store = new LocalBetaStore(null)
    const fetch = createLocalTransport(store, async () => new Response('asset'), 'http://local.test')
    const request = (path: string, body?: object) => fetch(`http://local.test/api/backend${path}`, { method: body ? 'POST' : 'GET', ...(body ? { body: JSON.stringify(body) } : {}) })
    const start = await (await request('/connections', { mateId: LOCAL_CHARACTER_ID })).json()
    const path = `/connections/${start.data.connectionId}`
    const say = (requestId: string) => request(`${path}/messages`, { requestId, characterId: LOCAL_CHARACTER_ID, content: '안녕', inputType: 'TEXT', tts: false })
    assert.equal((await say('one')).status, 200)
    const lines = async () => (await (await request(`/mates/${LOCAL_CHARACTER_ID}/messages?size=50`)).json()).data.messages as { requestId?: string }[]
    assert.ok((await lines()).some(value => value.requestId === 'one'))
    // An older server (QA switch): 409 while connected, nothing changes.
    session.set('capsule-local-reset-conflict', '1')
    const refused = await request(`/mates/${LOCAL_CHARACTER_ID}/conversation/reset`, {})
    assert.deepEqual([refused.status, (await refused.json()).code], [409, 'CONNECTION_IN_PROGRESS'])
    assert.ok((await lines()).some(value => value.requestId === 'one'))
    // The deployed behaviour: 204, the room (greeting lines too) is empty, and the connection still runs.
    session.delete('capsule-local-reset-conflict')
    assert.equal((await request(`/mates/${LOCAL_CHARACTER_ID}/conversation/reset`, {})).status, 204)
    assert.deepEqual(await lines(), [])
    assert.equal((await request(`${path}/heartbeat`, { connectedSeconds: 0, presentSeconds: 0, cameraOnSeconds: 0, pipSeconds: 0 })).status, 200)
    // The next turn starts fresh: an earlier requestId is not answered from the forgotten dialogue.
    const again = await say('one')
    assert.equal(again.status, 200)
    assert.equal((await again.json()).data.charged, 0)
    assert.equal((await lines()).filter(value => value.requestId === 'one').length, 2, 'both lines of the new turn')
  } finally {
    if (previous) Object.defineProperty(globalThis, 'sessionStorage', previous)
    else delete (globalThis as { sessionStorage?: unknown }).sessionStorage
    await server.close()
  }
})
