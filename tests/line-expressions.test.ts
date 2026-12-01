import assert from 'node:assert/strict'
import test from 'node:test'
import { ApiClient } from '../src/shared/api/client.ts'
import { audioPiece, expressionRef, messageLines, postMessage, streamMessage } from '../src/features/backend/message-stream.ts'
import { letterCount, lineAt, lineFace, lineFacePlan, nextLineFace, ReplyFaces, sameFace } from '../src/features/live2d/line-faces.ts'
import { dialoguePages } from '../src/features/mates/call-dialogue.ts'
import { VoicePlayer, type VoiceBuffer, type VoiceContext, type VoiceSource } from '../src/features/mates/voice-player.ts'
import type { ExpressionRef, MessageLine, MessageRequest, MessageStreamAudio } from '../src/shared/api/types.ts'

const face = (name: string, file: string | null = `exp/${name}.json`): ExpressionRef => ({ name, file })
const line = (content: string, name: string | null): MessageLine => ({ content, emotion: name, expression: name ? face(name) : null })

// ── Parsing (20 · 28 `lines`, 28 `audio.expression`) ──

test('lines: a valid list is kept in order; a face that is not an object, or names nothing, is no face', () => {
  const lines = messageLines([
    { content: '갑자기 그런 말 하지 마.', emotion: '수줍음', expression: { name: '수줍음', file: 'f/shy.json' } },
    { content: '…이상하잖아.', emotion: '삐짐', expression: { name: '삐짐' } },
    { content: '응.', emotion: null, expression: null },
    { content: '뭐.', emotion: 3, expression: 'smile' },
    { content: '그래.', expression: { name: '', file: 42 } },
  ])
  assert.deepEqual(lines, [
    { content: '갑자기 그런 말 하지 마.', emotion: '수줍음', expression: { name: '수줍음', file: 'f/shy.json' } },
    { content: '…이상하잖아.', emotion: '삐짐', expression: { name: '삐짐', file: null } },
    { content: '응.', emotion: null, expression: null },
    { content: '뭐.', emotion: null, expression: null },
    { content: '그래.', emotion: null, expression: null },
  ])
})

test('lines: missing, empty or malformed lists are dropped whole (the reply keeps one face)', () => {
  for (const bad of [undefined, null, [], 'lines', {}, [null], [{ content: '' }], [{ content: '좋아.' }, { emotion: '웃음' }], [{ content: 7 }], [['좋아.']]]) {
    assert.equal(messageLines(bad), undefined, JSON.stringify(bad))
  }
})

test('expressionRef and audio pieces: only a face naming something passes; anything else is null', () => {
  assert.deepEqual(expressionRef({ name: '웃음', file: 'f/laugh.json' }), { name: '웃음', file: 'f/laugh.json' })
  assert.deepEqual(expressionRef({ file: 'f/laugh.json' }), { file: 'f/laugh.json' })
  for (const bad of [null, undefined, '웃음', 3, [], {}, { name: ' ', file: null }]) assert.equal(expressionRef(bad), null)
  assert.deepEqual(audioPiece({ seq: 2, format: 'mp3', data: 'AA', expression: { name: '삐짐', file: null } }), { seq: 2, format: 'mp3', data: 'AA', expression: { name: '삐짐', file: null } })
  assert.equal(audioPiece({ seq: 0, data: 'AA' }).expression, null, 'an old server: no face, the one before stays')
  assert.equal(audioPiece({ seq: 0, data: 'AA', expression: 'happy' }).expression, null)
})

const body: MessageRequest = { requestId: 'r-1', characterId: 3, content: '졸려', inputType: 'TEXT', tts: true }
const event = (type: string, data: unknown) => `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`
function sseClient(chunks: string[]) {
  return new ApiClient(async () => new Response(new ReadableStream<Uint8Array>({
    start(controller) { for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk)); controller.close() },
  }), { headers: { 'content-type': 'text/event-stream' } }))
}

test('28: done carries checked lines, and each audio piece its checked face', async () => {
  const lines = [line('딸기우유? …사 오면,', '웃음'), line('생각해 볼게.', '수줍음')]
  const pieces: MessageStreamAudio[] = []
  const api = sseClient([
    event('reply', { content: '딸기우유?' }),
    event('audio', { seq: 0, format: 'mp3', data: 'AA', expression: { name: '웃음', file: 'exp/웃음.json' } }),
    event('done', { requestId: 'r-1', characterId: 3, content: '딸기우유? …사 오면, 생각해 볼게.', expression: face('웃음'), lines, voice: true }),
    event('audio', { seq: 1, format: 'mp3', data: 'AA', expression: 'bad' }),
    event('audio', { seq: 2, format: 'mp3', data: 'AA' }),
    event('audio_end', { chunks: 3, complete: true }),
  ])
  let closed!: () => void
  const over = new Promise<void>(resolve => { closed = resolve })
  const result = await streamMessage(api, 31, body, { onReply: () => {}, onAudio: audio => pieces.push(audio), onAudioClose: () => closed() })
  assert.deepEqual(result.lines, lines)
  await over
  assert.deepEqual(pieces.map(piece => piece.expression), [face('웃음'), null, null])
})

test('28 · 20: an old server (no lines) and a malformed list both leave `lines` out', async () => {
  const old = await streamMessage(sseClient([event('done', { requestId: 'r-1', content: '물 마시고 와.', expression: face('웃음') })]), 31, { ...body, tts: false }, { onReply: () => {} })
  assert.equal('lines' in old, false)
  assert.deepEqual(old.expression, face('웃음'))
  const bad = await streamMessage(sseClient([event('done', { requestId: 'r-1', content: '물.', lines: [{ content: '' }] })]), 31, { ...body, tts: false }, { onReply: () => {} })
  assert.equal('lines' in bad, false)
  const json = new ApiClient(async () => Response.json({ success: true, data: { requestId: 'r-1', content: '좋아. 가자.', lines: [{ content: '좋아.', emotion: '웃음', expression: null }, { content: '가자.', emotion: null, expression: { file: 'f.json' } }] } }))
  const posted = await postMessage(json, 31, { ...body, tts: false })
  assert.deepEqual(posted.lines, [{ content: '좋아.', emotion: '웃음', expression: null }, { content: '가자.', emotion: null, expression: { file: 'f.json' } }])
})

// ── Sentence boundaries (letters without spaces) ──

test('a plan places each sentence by letters without spaces; the box\'s pages count the same way', () => {
  const content = '…그거 나도 몰라. 같이 찾아보든가. 너 혼자 끙끙대는 거 보기 답답하니까.'
  const lines = [line('…그거 나도 몰라.', '웃음'), line('같이 찾아보든가.', '수줍음'), line('너 혼자 끙끙대는 거 보기 답답하니까.', '삐짐')]
  const plan = lineFacePlan(content, lines)!
  assert.deepEqual(plan.starts, [0, 8, 16])
  assert.equal(letterCount(' 같이  찾아\n보든가. '), 8)
  // However the box cuts its pages (sentences trimmed and joined with one space), the letters add up the same.
  for (const capacity of [14, 20, 46]) assert.equal(dialoguePages(content, capacity).reduce((sum, page) => sum + letterCount(page), 0), letterCount(content))
  // Boundaries: the first letter of a sentence on screen enters it.
  assert.equal(lineAt(plan, 0), 0)
  assert.equal(lineAt(plan, 8), 0, 'the last letter of the first sentence')
  assert.equal(lineAt(plan, 9), 1, 'the first letter of the second')
  assert.equal(lineAt(plan, 16), 1)
  assert.equal(lineAt(plan, 17), 2)
  assert.equal(lineAt(plan, 999), 2)
})

test('no plan: an old server, one line, or lines that do not add up to the reply shown', () => {
  assert.equal(lineFacePlan('좋아. 가자.', undefined), null)
  assert.equal(lineFacePlan('좋아. 가자.', [line('좋아. 가자.', null)]), null, 'a fallback, warning or resend: one line')
  assert.equal(lineFacePlan('좋아. 가자.', [line('좋아.', '웃음'), line('가자!!', '삐짐')]), null, 'letters differ')
  assert.ok(lineFacePlan('좋아.  가자.', [line('좋아.', '웃음'), line('가자.', '삐짐')]), 'spacing alone does not matter')
})

test('a line\'s face: the server face first, else its emotion name; faceless sentences keep the face before', () => {
  assert.deepEqual(lineFace(line('a', '웃음')), face('웃음'))
  assert.deepEqual(lineFace({ content: 'a', emotion: '삐짐', expression: null }), { name: '삐짐', file: null })
  assert.equal(lineFace({ content: 'a', emotion: null, expression: null }), null)
  const plan = { starts: [0, 5, 10], faces: [face('웃음'), null, face('삐짐')] }
  assert.deepEqual(nextLineFace(plan, 0, 7), { line: 1, face: null }, 'the face before stays')
  assert.deepEqual(nextLineFace(plan, 1, 11), { line: 2, face: face('삐짐') })
  assert.deepEqual(nextLineFace(plan, -1, 7), { line: 1, face: face('웃음') }, 'entered late: the newest face reached')
  assert.equal(sameFace(face('웃음'), { name: '웃음', file: 'exp/웃음.json' }), true)
  assert.equal(sameFace(face('웃음'), face('삐짐')), false)
})

// ── Which face shows when (ReplyFaces) ──

const CONTENT = '…그거 나도 몰라. 같이 찾아보든가. 너 혼자 끙끙대는 거 보기 답답하니까.'
const LINES = [line('…그거 나도 몰라.', '웃음'), line('같이 찾아보든가.', '수줍음'), line('너 혼자 끙끙대는 거 보기 답답하니까.', '삐짐')]
function faces() {
  const director = new ReplyFaces(), shown: string[] = []
  const begin = () => director.begin(expression => shown.push(expression.name ?? expression.file ?? '?'))
  return { director, shown, begin }
}

test('text turn: each sentence\'s face as the dialogue box types into it', () => {
  const { director, shown, begin } = faces()
  const turn = begin()
  director.typed('r-1:reply', 3) // the reply streams in and types before `done`
  turn.done({ requestId: 'r-1', content: CONTENT, expression: face('웃음'), lines: LINES, voice: false })
  assert.deepEqual(shown, ['웃음'])
  for (let letters = 4; letters <= 8; letters++) director.typed('r-1:reply', letters)
  assert.deepEqual(shown, ['웃음'], 'still the first sentence')
  director.typed('r-1:reply', 9)
  assert.deepEqual(shown, ['웃음', '수줍음'])
  director.typed('other:reply', 30)
  assert.deepEqual(shown, ['웃음', '수줍음'], 'another line in the box changes nothing')
  director.typed('r-1:reply', 17)
  director.typed('r-1:reply', 30)
  assert.deepEqual(shown, ['웃음', '수줍음', '삐짐'])
})

test('text turn: done after the box already reached a later sentence shows that sentence\'s face', () => {
  const { director, shown, begin } = faces()
  const turn = begin()
  director.typed('r-1:reply', 12)
  turn.done({ requestId: 'r-1', content: CONTENT, expression: face('웃음'), lines: LINES })
  assert.deepEqual(shown, ['수줍음'])
})

test('old server shape (no lines, pieces without faces): one face at done, exactly as before', () => {
  const { director, shown, begin } = faces()
  const turn = begin()
  turn.piece({ expression: null })
  turn.piece({})
  turn.done({ requestId: 'r-1', content: CONTENT, expression: face('웃음'), voice: true })
  director.typed('r-1:reply', 30)
  turn.voiceEnded(3)
  assert.deepEqual(shown, ['웃음'])
  const text = faces(), textTurn = text.begin()
  textTurn.done({ requestId: 'r-2', content: CONTENT, expression: face('웃음') })
  text.director.typed('r-2:reply', 30)
  assert.deepEqual(text.shown, ['웃음'])
  const none = faces(); none.begin().done({ requestId: 'r-3', content: '응.', expression: null })
  assert.deepEqual(none.shown, [])
})

test('voice turn: each piece\'s face as it starts; null keeps the face; done never takes it back; typing is ignored', () => {
  const { director, shown, begin } = faces()
  const turn = begin()
  turn.piece({ expression: face('웃음') })
  turn.done({ requestId: 'r-1', content: CONTENT, expression: face('웃음'), lines: LINES, voice: true })
  turn.piece({ expression: face('웃음') })
  turn.piece({ expression: face('수줍음') })
  turn.piece({ expression: null })
  director.typed('r-1:reply', 30)
  assert.deepEqual(shown, ['웃음', '수줍음'], 'typing does not lead a voiced turn')
  turn.piece({ expression: face('웃음') })
  // A piece of sentence 2 started before `done`: done's first face is older than what shows.
  const late = faces(), lateTurn = late.begin()
  lateTurn.piece({ expression: face('웃음') })
  lateTurn.piece({ expression: face('삐짐') })
  lateTurn.done({ requestId: 'r-2', content: CONTENT, expression: face('웃음'), lines: LINES, voice: true })
  assert.deepEqual(late.shown, ['웃음', '삐짐'])
  assert.deepEqual(shown, ['웃음', '수줍음', '웃음'])
})

test('voice turn: done\'s first face waits for the voice; a voice that never came hands over to the typing', () => {
  const { director, shown, begin } = faces()
  const turn = begin()
  turn.done({ requestId: 'r-1', content: CONTENT, expression: face('웃음'), lines: LINES, voice: true })
  assert.deepEqual(shown, ['웃음'])
  director.typed('r-1:reply', 12)
  assert.deepEqual(shown, ['웃음'])
  turn.voiceEnded(0)
  assert.deepEqual(shown, ['웃음', '수줍음'])
  director.typed('r-1:reply', 20)
  assert.deepEqual(shown, ['웃음', '수줍음', '삐짐'])
})

test('asked for voice but it came as text (done.voice false): sentences follow the typing', () => {
  const { director, shown, begin } = faces()
  const turn = begin()
  turn.done({ requestId: 'r-1', content: CONTENT, expression: face('웃음'), lines: LINES, voice: false })
  director.typed('r-1:reply', 9)
  assert.deepEqual(shown, ['웃음', '수줍음'])
})

test('a newer reply: the faces of the one before stop', () => {
  const { director, shown, begin } = faces()
  const first = begin()
  first.done({ requestId: 'r-1', content: CONTENT, expression: face('웃음'), lines: LINES })
  const second = begin()
  first.piece({ expression: face('삐짐') })
  director.typed('r-1:reply', 30)
  assert.deepEqual(shown, ['웃음'])
  second.done({ requestId: 'r-2', content: CONTENT, expression: face('웃음'), lines: LINES })
  assert.deepEqual(shown, ['웃음', '웃음'], 'a new reply shows its own first face')
})

// ── The voice player tells when each piece starts sounding ──

class FakeContext {
  currentTime = 0
  state: string
  destination = {}
  private listener: (() => void) | null = null
  constructor(state = 'running') { this.state = state }
  resume = async () => { this.state = 'running'; this.listener?.() }
  /** A wake from the audio side (statechange) at the current clock. */
  wake = () => this.listener?.()
  close = async () => { this.state = 'closed' }
  addEventListener = (_type: 'statechange', listener: () => void) => { this.listener = listener }
  removeEventListener = () => { this.listener = null }
  createGain = () => ({ gain: { value: 1 }, connect() {}, disconnect() {} })
  createAnalyser = () => ({ fftSize: 0, connect() {}, disconnect() {}, getByteTimeDomainData() {} })
  createBufferSource = (): VoiceSource => ({ buffer: null, onended: null, connect() {}, disconnect() {}, start() {}, stop() {} })
  /** 10 samples a byte at 1 kHz: 100 bytes = 1 s. */
  decodeAudioData = async (data: ArrayBuffer): Promise<VoiceBuffer> => ({ length: data.byteLength * 10, sampleRate: 1000, duration: data.byteLength / 100 })
}
const settle = () => new Promise(resolve => setTimeout(resolve, 0))
const id3 = (size: number) => Buffer.from([0x49, 0x44, 0x33, ...new Array(size - 3).fill(7)]).toString('base64')
const cut = (size: number) => Buffer.from(new Array(size).fill(7)).toString('base64')

test('voice: a piece is told when it starts sounding — a new file at its segment, a cut in proportion to its bytes', async () => {
  const context = new FakeContext()
  const voice = new VoicePlayer({ createContext: () => context as unknown as VoiceContext })
  const told: string[] = []
  const turn = voice.begin(audio => told.push(audio.expression?.name ?? 'null'))
  turn.push({ seq: 0, data: id3(50), expression: face('웃음') })
  turn.push({ seq: 1, data: cut(50), expression: face('웃음') })
  turn.push({ seq: 2, data: id3(100), expression: face('수줍음') })
  turn.push({ seq: 3, data: cut(100), expression: null })
  turn.end({ chunks: 4, complete: true })
  for (let i = 0; i < 6; i++) await settle()
  // Segment 1 (pieces 0 · 1) starts at 0.06 s and lasts 1 s; segment 2 (pieces 2 · 3, 2 s) from 1.06 s.
  const at = (time: number) => { context.currentTime = time; context.wake() }
  at(0.05); assert.deepEqual(told, [], 'scheduled a moment ahead: not yet heard')
  at(0.07); assert.deepEqual(told, ['웃음'])
  at(0.5); assert.deepEqual(told, ['웃음'], 'piece 1 starts half-way (0.56 s)')
  at(0.57); assert.deepEqual(told, ['웃음', '웃음'])
  at(1.07); assert.deepEqual(told, ['웃음', '웃음', '수줍음'])
  at(2.05); assert.deepEqual(told, ['웃음', '웃음', '수줍음'], 'piece 3 starts half-way (2.06 s)')
  at(2.07); assert.deepEqual(told, ['웃음', '웃음', '수줍음', 'null'], 'a piece without a face is told too (the face before stays)')
  voice.stop()
})

test('voice: nothing is told while the browser holds the sound, nor after the voice stops', async () => {
  const context = new FakeContext('suspended')
  const voice = new VoicePlayer({ createContext: () => context as unknown as VoiceContext })
  const told: string[] = []
  const turn = voice.begin(audio => told.push(audio.expression?.name ?? 'null'))
  context.resume = async () => {} // stays held
  turn.push({ seq: 0, data: id3(50), expression: face('웃음') })
  turn.end({ chunks: 1, complete: true })
  for (let i = 0; i < 4; i++) await settle()
  context.currentTime = 1
  context.wake()
  assert.deepEqual(told, [])
  context.state = 'running'
  context.wake()
  assert.deepEqual(told, ['웃음'], 'heard once sound runs')
  const next = voice.begin(audio => told.push(audio.expression?.name ?? 'null'))
  next.push({ seq: 0, data: id3(50), expression: face('삐짐') })
  voice.stop()
  for (let i = 0; i < 4; i++) await settle()
  context.currentTime = 5
  context.wake()
  assert.deepEqual(told, ['웃음'])
})

test('voice: begin() without a listener plays as before', async () => {
  const context = new FakeContext()
  const voice = new VoicePlayer({ createContext: () => context as unknown as VoiceContext })
  const turn = voice.begin()
  turn.push({ seq: 0, data: id3(50), expression: face('웃음') })
  turn.end({ chunks: 1, complete: true })
  for (let i = 0; i < 4; i++) await settle()
  context.currentTime = 0.5
  context.wake()
  assert.equal(voice.getSnapshot(), 'playing')
  voice.stop()
})
