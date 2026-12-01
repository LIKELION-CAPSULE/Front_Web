import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { ApiClient } from '../src/shared/api/client.ts'
import { serverMessageId } from '../src/shared/api/message-id.ts'
import { postMessage, streamMessage } from '../src/features/backend/message-stream.ts'
import { chatMessage, deleteChatLine, forgetAllChatRooms, mergeChatHistory } from '../src/features/mates/chat-room.ts'
import { LocalBetaStore, LOCAL_CHARACTER_ID } from '../src/features/local-demo/store.ts'
import type { ChatMessage, MessageRequest } from '../src/shared/api/types.ts'
import type { Message } from '../src/features/demo/types.ts'

const body: MessageRequest = { requestId: 'r-1', characterId: 3, content: '졸려', inputType: 'TEXT' }
const done = { requestId: 'r-1', characterId: 3, content: '물 마시고 와.', affinity: { delta: 1 } }
const sse = (data: unknown) => new Response(`event: done\ndata: ${JSON.stringify(data)}\n\n`, { headers: { 'content-type': 'text/event-stream' } })
const streamed = (payload: unknown) => streamMessage(new ApiClient(async () => sse(payload)), 5, body, { onReply: () => {} })
const posted = (payload: unknown) => postMessage(new ApiClient(async () => Response.json({ success: true, data: payload })), 5, body)

test('serverMessageId: a positive whole number or a text, as a string; anything else is none', () => {
  assert.equal(serverMessageId(41), '41')
  assert.equal(serverMessageId(' 42 '), '42')
  for (const bad of [0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 2, '', '  ', null, undefined, {}, [], true]) assert.equal(serverMessageId(bad), undefined, String(bad))
})

test('28 done · 20: userMessageId and replyMessageId are kept as strings (present / absent / invalid)', async () => {
  for (const read of [streamed, posted]) {
    const present = await read({ ...done, userMessageId: 101, replyMessageId: '102' })
    assert.equal(present.userMessageId, '101')
    assert.equal(present.replyMessageId, '102')
    // An old server: neither id.
    const absent = await read(done)
    assert.equal('userMessageId' in absent, false)
    assert.equal('replyMessageId' in absent, false)
    // A broken one is dropped on its own; the other and the reply stay.
    const invalid = await read({ ...done, userMessageId: 0, replyMessageId: 7 })
    assert.equal('userMessageId' in invalid, false)
    assert.equal(invalid.replyMessageId, '7')
    assert.equal(invalid.content, '물 마시고 와.')
    const junk = await read({ ...done, userMessageId: { id: 1 }, replyMessageId: null })
    assert.equal('userMessageId' in junk, false)
    assert.equal('replyMessageId' in junk, false)
  }
})

/** The two lines as the app holds them just after `done` (DemoProvider.sendMessage with the ids). */
const fresh = (requestId: string, ids?: { user?: string; reply?: string }): Message[] => [
  { id: `${requestId}:user`, requestId, sessionId: '70', characterId: '4', sender: 'user', text: '졸려', voice: false, delivery: 'confirmed', createdAt: 1_700_000_000_000, ...(ids?.user ? { messageId: ids.user } : {}) },
  { id: `${requestId}:reply`, requestId, sessionId: '70', characterId: '4', sender: 'character', text: '물 마시고 와.', voice: false, delivery: 'confirmed', createdAt: 1_700_000_000_500, ...(ids?.reply ? { messageId: ids.reply } : {}) },
]
const server = (requestId: string, userId: number, replyId: number): ChatMessage[] => [
  { requestId, messageId: userId, sender: 'USER', content: '졸려', createdAt: new Date(1_700_000_000_000).toISOString(), connectionId: 70 },
  { requestId, messageId: replyId, sender: 'MATE', content: '물 마시고 와.', createdAt: new Date(1_700_000_000_500).toISOString(), connectionId: 70 },
]

test('the fresh pair deletes with its own ids, with no re-read of 32', async () => {
  forgetAllChatRooms()
  const [user, reply] = fresh('r1', { user: '101', reply: '102' })
  const sent: string[] = []
  assert.equal(await deleteChatLine(7, '4', { id: user!.id, messageId: user!.messageId! }, async id => { sent.push(id) }), 'deleted')
  assert.equal(await deleteChatLine(7, '4', { id: reply!.id, messageId: reply!.messageId! }, async id => { sent.push(id) }), 'deleted')
  assert.deepEqual(sent, ['101', '102'])
  forgetAllChatRooms()
})

test('32 after the fresh pair: no duplicate lines; same ids stay; an old server leaves the pair id-less until 32 gives them', () => {
  const history = server('r1', 101, 102).map(item => chatMessage(item, '4'))
  // With the ids already on the lines: this browser's copies stay, once each.
  const withIds = fresh('r1', { user: '101', reply: '102' })
  const merged = mergeChatHistory(history, withIds, '70', true)
  assert.deepEqual(merged.map(message => message.id), ['r1:user', 'r1:reply'])
  assert.deepEqual(merged.map(message => message.messageId), ['101', '102'])
  assert.equal(merged[0], withIds[0], 'this browser\'s copy is kept')
  // Without (old server): the copies take the ids from 32, still once each.
  const without = mergeChatHistory(history, fresh('r1'), '70', true)
  assert.deepEqual(without.map(message => message.id), ['r1:user', 'r1:reply'])
  assert.deepEqual(without.map(message => message.messageId), ['101', '102'])
  // Before 32 has been read at all, the pair has no id: no 「지우기」 yet (as before).
  assert.deepEqual(mergeChatHistory([], fresh('r1'), '70', false).map(message => message.messageId), [undefined, undefined])
})

test('mock 20 · 28 · 32 · 55: done carries the ids 32 lists, a resend gets the same ones, delete by them works; `legacy` sends none', async () => {
  const viteServer = await createServer({ configFile: false, envDir: false, logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, watch: null }, resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } } })
  const quirks = new Map<string, string>()
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: { getItem: (key: string) => quirks.get(key) ?? null, setItem: () => {}, removeItem: () => {} } })
  try {
    const { createLocalTransport } = await viteServer.ssrLoadModule('/src/features/local-demo/transport.ts') as typeof import('../src/features/local-demo/transport.ts')
    const store = new LocalBetaStore(null)
    const fetch = createLocalTransport(store, async () => new Response('asset'), 'http://local.test')
    const call = (path: string, init: { method?: string; body?: object } = {}) =>
      fetch(`http://local.test/api/backend${path}`, { method: init.method ?? (init.body ? 'POST' : 'GET'), ...(init.body ? { body: JSON.stringify(init.body) } : {}) })
    const start = await (await call('/connections', { body: { mateId: LOCAL_CHARACTER_ID } })).json()
    const connectionId = start.data.connectionId
    const send = async (requestId: string) => (await (await call(`/connections/${connectionId}/messages`, { body: { requestId, characterId: LOCAL_CHARACTER_ID, content: '졸려', inputType: 'TEXT' } })).json()).data
    const read = async () => (await (await call(`/mates/${LOCAL_CHARACTER_ID}/messages`)).json()).data.messages as ChatMessage[]

    const first = await send('req-a')
    assert.equal(typeof first.userMessageId, 'number')
    assert.equal(typeof first.replyMessageId, 'number')
    assert.notEqual(first.userMessageId, first.replyMessageId)
    const listed = (await read()).filter(item => item.requestId === 'req-a')
    assert.deepEqual(listed.map(item => [item.sender, item.messageId]).sort(), [['MATE', first.replyMessageId], ['USER', first.userMessageId]].sort(), '32 lists the very ids 20 gave')
    const again = await send('req-a')
    assert.equal(again.userMessageId, first.userMessageId, 'a resend: the same ids')
    assert.equal(again.replyMessageId, first.replyMessageId)
    assert.equal((await read()).filter(item => item.requestId === 'req-a').length, 2, 'and no second pair')

    // Delete the fresh user line and reply by the ids from 20.
    assert.equal((await call(`/mates/${LOCAL_CHARACTER_ID}/messages/${first.userMessageId}`, { method: 'DELETE' })).status, 204)
    assert.deepEqual((await read()).filter(item => item.requestId === 'req-a').map(item => item.messageId), [first.replyMessageId])
    assert.equal((await call(`/mates/${LOCAL_CHARACTER_ID}/messages/${first.replyMessageId}`, { method: 'DELETE' })).status, 204)
    assert.equal((await read()).some(item => item.requestId === 'req-a'), false)

    quirks.set('capsule-local-stream', 'legacy')
    const old = await send('req-b')
    assert.equal('userMessageId' in old, false)
    assert.equal('replyMessageId' in old, false)
  } finally {
    Reflect.deleteProperty(globalThis, 'sessionStorage')
    await viteServer.close()
  }
})
