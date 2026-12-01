import assert from 'node:assert/strict'
import test, { mock } from 'node:test'
import { VoicePlayer, type VoiceBuffer, type VoiceContext, type VoiceSource, type VoiceSpeech } from '../src/features/mates/voice-player.ts'
import { mateTalking, mateVoiceSpeech } from '../src/features/mate-render/mate-talking.ts'
import { SampleAudioPlayer } from '../src/features/mates/sample-audio.ts'

/** Web Audio stand-in: 10 samples per byte at 1 kHz; sources are kept so a test can end them (`onended`). */
class FakeContext {
  currentTime = 0
  state: string
  destination = {}
  sources: { source: VoiceSource; when: number; offset: number; duration: number; stopped: boolean }[] = []
  failOn: (size: number) => boolean = () => false
  private listener: (() => void) | null = null
  constructor(state = 'running') { this.state = state }
  resume = async () => { this.state = 'running'; this.listener?.() }
  close = async () => { this.state = 'closed' }
  addEventListener = (_type: 'statechange', listener: () => void) => { this.listener = listener }
  removeEventListener = () => { this.listener = null }
  createGain = () => ({ gain: { value: 1 }, connect() {}, disconnect() {} })
  createAnalyser = () => ({ fftSize: 0, connect() {}, disconnect() {}, getByteTimeDomainData(array: Uint8Array) { array.fill(200) } })
  createBufferSource = (): VoiceSource => {
    const source: VoiceSource = {
      buffer: null, onended: null, connect() {}, disconnect() {},
      start: (when = 0, offset = 0, duration = 0) => { this.sources.push({ source, when, offset, duration, stopped: false }) },
      stop: () => { const entry = this.sources.find(value => value.source === source); if (entry) entry.stopped = true },
    }
    return source
  }
  decodeAudioData = async (data: ArrayBuffer): Promise<VoiceBuffer> => {
    if (this.failOn(data.byteLength)) throw new Error('cannot decode')
    return { length: data.byteLength * 10, sampleRate: 1000, duration: data.byteLength / 100 }
  }
  /** The browser finishing a source. */
  end(index: number) { this.sources[index]!.source.onended?.() }
}
// The player's wake-up timers (`setTimeout`) run on node:test's mock clock (`voiceTest`), never on real time: a loaded machine
// that delays a real timer past the test's own wait used to flake these. `settle` only lets the decode promises finish.
const settle = async () => { for (let i = 0; i < 8; i++) await new Promise(resolve => setImmediate(resolve)) }
/** A voice test with `setTimeout` mocked; `advance` moves it. */
function voiceTest(name: string, body: () => Promise<void>) {
  test(name, async () => {
    mock.timers.enable({ apis: ['setTimeout'] })
    try { await body() } finally { mock.timers.reset() }
  })
}
async function advance(ms: number) {
  mock.timers.tick(ms)
  await settle()
}
/** A whole small mp3 file (ID3 start): each one is its own segment, scheduled back to back. */
const file = (size: number) => Buffer.from([0x49, 0x44, 0x33, ...new Array(size - 3).fill(7)]).toString('base64')

function setup(state?: string) {
  const context = new FakeContext(state)
  let now = 0
  const voice = new VoicePlayer({ createContext: () => context as unknown as VoiceContext, now: () => now, gapHoldMs: 300 })
  // The call screen prepares the audio when it opens (use-voice-reply.ts).
  voice.prepare()
  const seen: VoiceSpeech[] = []
  voice.subscribe(() => { if (seen.at(-1) !== voice.getSpeech()) seen.push(voice.getSpeech()) })
  return { voice, context, seen, tick: (ms: number) => { now += ms } }
}
/** Moves the audio clock and lets the player's wake-up timer run (80 ms is longer than any wake-up it sets here). */
async function clock(context: FakeContext, at: number) {
  context.currentTime = at
  await advance(80)
}

voiceTest('voice: speaking starts when the first piece really sounds, not when it is asked for or decoded', async () => {
  const { voice, context } = setup()
  assert.equal(voice.getSpeech(), 'none')
  const turn = voice.begin()
  assert.equal(voice.getSpeech(), 'waiting', 'asked for: the mouth waits')
  turn.push({ seq: 0, data: file(40) })
  await settle()
  assert.equal(context.sources.length, 1)
  assert.ok(context.sources[0]!.when > context.currentTime, 'scheduled a moment ahead')
  assert.equal(voice.getSpeech(), 'waiting', 'decoded and scheduled, not sounding yet')
  await clock(context, context.sources[0]!.when)
  assert.equal(voice.getSpeech(), 'speaking', 'on at the moment it sounds')
})

voiceTest('voice: kept on between pieces, off only when the last piece has played — audio_end alone does not end it', async () => {
  const { voice, context, seen } = setup()
  const turn = voice.begin()
  turn.push({ seq: 0, data: file(40) })
  turn.push({ seq: 1, data: file(40) })
  // `audio_end` comes as soon as the server has sent every piece, long before they have played.
  turn.end({ chunks: 2, complete: true })
  await settle()
  assert.equal(context.sources.length, 2)
  const [first, second] = context.sources
  assert.ok(first && second && Math.abs(second.when - (first.when + first.duration)) < 1e-9, 'back to back')
  assert.equal(voice.getSpeech(), 'waiting', 'audio_end before anything sounds: still on its way')
  await clock(context, first.when)
  assert.equal(voice.getSpeech(), 'speaking', 'audio_end received, the voice plays on')
  // The first piece ends a hair before the next one is reached on the clock: no off/on between them.
  context.currentTime = second.when - 0.002
  context.end(0)
  assert.equal(voice.getSpeech(), 'speaking', 'the join between pieces stays on')
  await clock(context, second.when)
  assert.equal(voice.getSpeech(), 'speaking')
  context.currentTime = second.when + second.duration
  context.end(1)
  assert.equal(voice.getSpeech(), 'none', 'off when the last piece has played')
  assert.deepEqual(seen, ['waiting', 'speaking', 'none'], 'one on, one off: no flicker')
})

voiceTest('voice: a short gap while the next piece is on its way stays on; a long one waits; a late piece speaks again', async () => {
  const { voice, context, tick } = setup()
  const turn = voice.begin()
  turn.push({ seq: 0, data: file(30) })
  await settle()
  await clock(context, context.sources[0]!.when)
  assert.equal(voice.getSpeech(), 'speaking')
  context.end(0)
  assert.equal(voice.getSpeech(), 'speaking', 'more may come (no audio_end yet): held through a short gap')
  tick(200)
  turn.push({ seq: 1, data: file(30) })
  await settle()
  await clock(context, context.sources[1]!.when)
  assert.equal(voice.getSpeech(), 'speaking', 'the next piece arrived within the hold')
  for (let i = 1; i < context.sources.length; i++) context.end(i)
  assert.equal(voice.getSpeech(), 'speaking')
  // The hold (300 ms in this test) runs out: the player wakes and says `waiting`.
  tick(400)
  await advance(350)
  assert.equal(voice.getSpeech(), 'waiting', 'a gap past the hold: the mouth stops while the voice is still expected')
  turn.end(null)
  await settle()
  // The stream closed: the held-back tail of the last cut still plays, then nothing is left.
  for (let i = 0; i < context.sources.length; i++) context.end(i)
  assert.equal(voice.getSpeech(), 'none', 'the stream closed and everything played')
})

voiceTest('voice: stop, cut, release, a failed decode, a voice that never came and a held (blocked) voice are all off', async () => {
  {
    const { voice, context } = setup()
    voice.play(file(20))
    await settle()
    await clock(context, context.sources[0]!.when)
    assert.equal(voice.getSpeech(), 'speaking')
    voice.stop()
    assert.equal(voice.getSpeech(), 'none', 'stopped (a new reply, the user talking)')
  }
  {
    const { voice, context } = setup()
    voice.play(file(20))
    await settle()
    await clock(context, context.sources[0]!.when)
    voice.cut()
    assert.equal(voice.getSpeech(), 'none', 'cut (muted, hidden tab, call ending)')
  }
  {
    const { voice, context } = setup()
    voice.play(file(20))
    await settle()
    await clock(context, context.sources[0]!.when)
    voice.release()
    assert.equal(voice.getSpeech(), 'none', 'released (the call screen going away)')
  }
  {
    const { voice, context } = setup()
    context.failOn = () => true
    voice.play(file(20))
    assert.equal(voice.getSpeech(), 'waiting')
    await settle()
    assert.equal(voice.getSpeech(), 'none', 'a voice that cannot be decoded ends quietly')
  }
  {
    const { voice } = setup()
    const turn = voice.begin()
    turn.end({ chunks: 0, complete: false })
    await settle()
    assert.equal(voice.getSpeech(), 'none', 'a voice turn whose speech failed (no piece)')
  }
  {
    const { voice, context } = setup('suspended')
    context.resume = async () => { /* held until a gesture */ }
    voice.play(file(20))
    await settle()
    assert.equal(voice.getSnapshot(), 'blocked')
    assert.equal(voice.getSpeech(), 'none', 'held by the browser: nothing is heard')
  }
})

/** Runs `mateTalking` over steps of [voice, typing] and returns the mouth at each step. */
function run(steps: [VoiceSpeech, boolean][]) {
  let claimed = false
  return steps.map(([voice, typing]) => {
    const next = mateTalking({ voice, typing, claimed })
    claimed = next.claimed
    return next.talking
  })
}
/** Times the mouth turned on. */
const starts = (talking: boolean[]) => talking.filter((value, index) => value && !talking[index - 1]).length

test('no voice: the mouth talks exactly while the line types', () => {
  assert.deepEqual(run([['none', false], ['none', true], ['none', true], ['none', false]]), [false, true, true, false])
})

test('with a voice: the voice span decides, the typing text does not', () => {
  // Asked for at send; the line types while the voice is decoded; it sounds; the text ends first; the voice ends.
  const talking = run([['waiting', false], ['waiting', true], ['speaking', true], ['speaking', false], ['none', false]])
  assert.deepEqual(talking, [false, false, true, true, false])
  // The voice ends first while the line still types: off, and not on again for the rest of that line.
  assert.deepEqual(run([['waiting', true], ['speaking', true], ['none', true], ['none', true], ['none', false]]), [false, true, false, false, false])
  // The next line without a voice talks again.
  assert.deepEqual(run([['speaking', true], ['none', true], ['none', false], ['none', true]]), [true, false, false, true])
})

test('both together never flicker: one start per line', () => {
  // The line was typing (no voice yet: held by the browser), then the voice sounds: stays on.
  assert.equal(starts(run([['none', true], ['speaking', true], ['speaking', true], ['speaking', false], ['none', false]])), 1)
  // A voice that speaks across two typing lines.
  assert.equal(starts(run([['waiting', true], ['speaking', true], ['speaking', false], ['speaking', true], ['none', true], ['none', false]])), 1)
  // A voice that fails before it sounds: the typing line takes the mouth from then on.
  assert.deepEqual(run([['waiting', true], ['waiting', true], ['none', true], ['none', false]]), [false, false, true, false])
  // A stall between pieces past the hold: off while it waits; the voice resumes: on again (two real spans of speech).
  assert.deepEqual(run([['speaking', true], ['waiting', true], ['speaking', true], ['none', false]]), [true, false, true, false])
})

test('tap voice: the reply voice wins, else the tap voice (loading → waiting, playing → speaking)', () => {
  assert.equal(mateVoiceSpeech('none', 'idle'), 'none')
  assert.equal(mateVoiceSpeech('none', 'error'), 'none')
  assert.equal(mateVoiceSpeech('none', 'loading'), 'waiting')
  assert.equal(mateVoiceSpeech('none', 'playing'), 'speaking')
  assert.equal(mateVoiceSpeech('waiting', 'playing'), 'waiting')
  assert.equal(mateVoiceSpeech('speaking', 'idle'), 'speaking')
})

test('volume 0: neither the reply voice nor a tap voice is heard, so the speech is none (the typing line decides)', () => {
  for (const reply of ['none', 'waiting', 'speaking'] as const) {
    for (const tap of ['idle', 'loading', 'playing', 'error'] as const) assert.equal(mateVoiceSpeech(reply, tap, true), 'none')
  }
  assert.equal(mateVoiceSpeech('speaking', 'idle', false), 'speaking')
  // With the volume 0 the typing line moves the mouth even while the (silent) reply voice reports speaking.
  assert.equal(mateTalking({ voice: mateVoiceSpeech('speaking', 'idle', true), typing: true, claimed: false }).talking, true)
})

test('tap voice: the mouth talks from the sound to its end, not while the letters type', async () => {
  const listeners: Record<string, () => void> = {}
  let started!: () => void
  const audio = {
    play: () => new Promise<void>(resolve => { started = resolve }),
    pause() {}, load() {}, removeAttribute() {},
    addEventListener: (type: string, listener: () => void) => { listeners[type] = listener },
    removeEventListener() {},
  }
  const player = new SampleAudioPlayer(() => audio)
  let claimed = false
  const mouth = (typing: boolean) => {
    const next = mateTalking({ voice: mateVoiceSpeech('none', player.getSnapshot()), typing, claimed })
    claimed = next.claimed
    return next.talking
  }
  const playing = player.play('/voice/tap/chaerin/EP01-1.mp3')
  // The line already types while the file loads: no talk before the sound.
  assert.equal(mouth(true), false)
  started(); await playing
  assert.equal(mouth(true), true)
  assert.equal(mouth(true), true)
  // The sound ends while the letters still type: closed, and not on again for that line.
  listeners.ended!()
  assert.equal(mouth(true), false)
  assert.equal(mouth(true), false)
  assert.equal(mouth(false), false)
  // The other way round: the letters finished long ago, the sound goes on: still talking until it ends.
  const again = player.play('/voice/tap/chaerin/EP01-2.mp3')
  started(); await again
  assert.equal(mouth(false), true)
  listeners.ended!()
  assert.equal(mouth(false), false)
})

test('tap voice: stop and a failed load close the mouth', async () => {
  const listeners: Record<string, () => void> = {}
  const audio = {
    play: async () => {}, pause() {}, load() {}, removeAttribute() {},
    addEventListener: (type: string, listener: () => void) => { listeners[type] = listener },
    removeEventListener() {},
  }
  const player = new SampleAudioPlayer(() => audio)
  await player.play('/a.mp3')
  assert.equal(mateVoiceSpeech('none', player.getSnapshot()), 'speaking')
  player.stop()
  assert.equal(mateVoiceSpeech('none', player.getSnapshot()), 'none')
  await player.play('/a.mp3')
  listeners.error!()
  assert.equal(mateVoiceSpeech('none', player.getSnapshot()), 'none')
})
