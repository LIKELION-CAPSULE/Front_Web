import assert from 'node:assert/strict'
import test from 'node:test'
import { ApiClient } from '../src/shared/api/client.ts'
import { spokenReply, streamMessage } from '../src/features/backend/message-stream.ts'
import { VoiceChunkQueue, voiceMissing } from '../src/features/mates/voice-reply.ts'
import type { MessageRequest, MessageStreamAudioEnd } from '../src/shared/api/types.ts'

const event = (type: string, data: unknown) => `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`
function sse(chunks: string[]) {
  const encoder = new TextEncoder()
  return new Response(new ReadableStream<Uint8Array>({
    start(controller) { for (const chunk of chunks) controller.enqueue(encoder.encode(chunk)); controller.close() },
  }), { headers: { 'content-type': 'text/event-stream;charset=UTF-8' } })
}
const client = (response: () => Response) => new ApiClient(async () => response())
const body: MessageRequest = { requestId: 'r-1', characterId: 3, content: '오늘 뭐 했어?', inputType: 'TEXT', tts: true }
const LINE = '음, 오늘은 너랑 공부한 게 제일 좋았어.'
const INTERNAL = '표정: 기본\n지문: 살짝 웃으며 고개를 끄덕인다.\n말:'

test('spokenReply: line heads 표정 · 지문 dropped, only what follows 말: is the line; a sentence is never touched', () => {
  assert.equal(spokenReply(LINE), LINE)
  assert.equal(spokenReply(INTERNAL), null, 'the format with nothing spoken yet: keep what is shown')
  assert.equal(spokenReply('표정: 기본\n지문: 웃는다.\n말: 좋아'), '좋아')
  assert.equal(spokenReply('표정: 기본\n말: 좋아.\n그럼 같이 해 보자.'), '좋아.\n그럼 같이 해 보자.')
  assert.equal(spokenReply('표정：웃음\n말：응!'), '응!', 'full-width colons too')
  assert.equal(spokenReply('지문: 고개를 갸웃한다.'), null)
  // 「말:」 in the middle of a line is part of the sentence.
  assert.equal(spokenReply('네가 아까 말: 이라고 했잖아'), '네가 아까 말: 이라고 했잖아')
  assert.equal(spokenReply('표정이 밝네!'), '표정이 밝네!')
  // The first letters of a label are held for one piece; ordinary words are not.
  assert.equal(spokenReply('표'), null)
  assert.equal(spokenReply('말'), null)
  assert.equal(spokenReply('말도 안 돼!'), '말도 안 돼!')
  assert.equal(spokenReply('지문이 뭐야?'), '지문이 뭐야?')
})

test('the 2026-11-29 stream: an internal-format reply mid-stream never reaches the screen, the line stays, done is the line', async () => {
  const replies: string[] = []
  const ends: MessageStreamAudioEnd[] = []
  let closed = 0
  const api = client(() => sse([
    event('reply', { content: '음,' }),
    event('reply', { content: INTERNAL }),
    event('reply', { content: '음, 오늘은' }),
    event('reply', { content: LINE }),
    event('done', { success: true, data: { requestId: 'r-1', characterId: 3, content: LINE, voice: true, charged: 20 } }),
    event('audio_end', { chunks: 0, complete: false }),
  ]))
  const result = await streamMessage(api, 7, body, {
    onReply: text => replies.push(text),
    onAudio: () => assert.fail('no piece came'),
    onAudioEnd: end => ends.push(end),
    onAudioClose: () => { closed++ },
  })
  assert.deepEqual(replies, ['음,', '음, 오늘은', LINE])
  assert.equal(result.content, LINE)
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.deepEqual(ends, [{ chunks: 0, complete: false }])
  assert.equal(closed, 1)
})

test('done in the internal format: its spoken part, or the line already shown', async () => {
  const run = async (content: string) => streamMessage(client(() => sse([
    event('reply', { content: '좋아, 같이 하자.' }),
    event('done', { requestId: 'r-1', characterId: 3, content }),
  ])), 7, { ...body, tts: false }, { onReply: () => {} })
  assert.equal((await run('표정: 기본\n말: 좋아, 같이 하자!')).content, '좋아, 같이 하자!')
  assert.equal((await run(INTERNAL)).content, '좋아, 같이 하자.')
})

test('voiceMissing: voiced (done.voice) but nothing came once the voice is over; a cut voice that played some is not', () => {
  const voiced = { requestedVoice: true, doneVoice: true }
  assert.equal(voiceMissing({ ...voiced, end: { chunks: 0, complete: false }, pieces: 0 }), true, '(a) audio_end chunks 0')
  assert.equal(voiceMissing({ ...voiced, end: null, pieces: 0 }), true, '(b) closed without audio_end and no piece')
  assert.equal(voiceMissing({ ...voiced, end: { chunks: 5, complete: false }, pieces: 2 }), false, 'cut partway: what came plays')
  assert.equal(voiceMissing({ ...voiced, end: { chunks: 3, complete: true }, pieces: 3 }), false)
  assert.equal(voiceMissing({ ...voiced, end: undefined, pieces: 0 }), false, 'not over yet')
  assert.equal(voiceMissing({ requestedVoice: true, doneVoice: false, end: null, pieces: 0 }), false, 'credits short: the other note')
  assert.equal(voiceMissing({ requestedVoice: false, doneVoice: true, end: null, pieces: 0 }), false)
  // The queue agrees: nothing delivered, incomplete.
  assert.deepEqual(new VoiceChunkQueue().end({ chunks: 0, complete: false }), { complete: false, delivered: 0 })
})
