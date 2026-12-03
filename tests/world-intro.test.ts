import test from 'node:test'
import assert from 'node:assert/strict'
import { advanceIntro, FAST_SPEED, INTRO_PACE, INTRO_START, introDuration, introKeyCounts, parseWorldIntro, readingTime, type IntroState, type WorldIntro } from '../src/features/mates/world-intro.ts'
import { connectionIntro } from '../src/features/backend/adapters.ts'

test('16 intro: a text split into paragraphs by blank lines', () => {
  assert.deepEqual(parseWorldIntro({ text: '첫 문단이다.\n\n둘째 문단이다.\n\n\n셋째.' }), { paragraphs: ['첫 문단이다.', '둘째 문단이다.', '셋째.'] })
  // Windows line ends, spaces on the blank line, a line break inside a paragraph (one space).
  assert.deepEqual(parseWorldIntro({ text: '  하나\r\n둘\r\n \r\n셋  ' }), { paragraphs: ['하나 둘', '셋'] })
})

test('16 intro: absent or malformed is no narration (never an error)', () => {
  for (const raw of [undefined, null, '', 'text', 3, [], { text: null }, { text: 3 }, { text: '' }, { text: '\n\n  \n\n' }, { body: '문단' }]) {
    assert.equal(parseWorldIntro(raw), null, JSON.stringify(raw))
  }
})

test('adapter: 16 with intro, 17 or an older 16 without it', () => {
  assert.deepEqual(connectionIntro({ connectionId: 1, intro: { text: '가.\n\n나.' } }), { paragraphs: ['가.', '나.'] })
  assert.equal(connectionIntro({ connectionId: 1, intro: null }), null)
  assert.equal(connectionIntro({ connectionId: 1 }), null)
  assert.equal(connectionIntro({ connectionId: 1, intro: { text: 42 } }), null)
  assert.equal(connectionIntro({ connectionId: 1, intro: ['가'] }), null)
  assert.equal(connectionIntro(null), null)
})

const intro: WorldIntro = { paragraphs: ['가나다라', '마바'] }
/** Steps the timeline in frames of `frame` ms until done (or `limit` ms), returning the time it took. */
function runToEnd(fast: boolean, { reduced = false, frame = 16 } = {}) {
  let state: IntroState = INTRO_START
  let at = 0
  while (state.phase !== 'done' && at < 120_000) { state = advanceIntro(state, intro, frame, { fast, reduced }); at += frame }
  return at
}

test('narration timeline: letters, the gap, the last hold, then done', () => {
  let state = advanceIntro(INTRO_START, intro, INTRO_PACE.letter * 2)
  assert.deepEqual([state.paragraph, state.shown, state.phase], [0, 2, 'typing'])
  state = advanceIntro(state, intro, INTRO_PACE.letter * 2)
  assert.deepEqual([state.paragraph, state.shown, state.phase], [0, 4, 'gap'])
  state = advanceIntro(state, intro, INTRO_PACE.paragraphGap)
  assert.deepEqual([state.paragraph, state.shown, state.phase], [1, 0, 'typing'])
  state = advanceIntro(state, intro, INTRO_PACE.letter * 2)
  assert.equal(state.phase, 'hold')
  state = advanceIntro(state, intro, INTRO_PACE.hold - 1)
  assert.equal(state.phase, 'hold')
  state = advanceIntro(state, intro, 1)
  assert.equal(state.phase, 'done')
  // Done stays done; nothing happens without time.
  assert.equal(advanceIntro(state, intro, 1000), state)
  assert.equal(advanceIntro(INTRO_START, intro, 0), INTRO_START)
  assert.equal(introDuration(intro), INTRO_PACE.letter * 6 + INTRO_PACE.paragraphGap + INTRO_PACE.hold)
})

test('narration timeline: a sentence end and a comma hold the next letter', () => {
  const stop: WorldIntro = { paragraphs: ['가. 나, 다'] }
  // 「가」 then 「.」 (+ the stop): the space waits for the stop to pass.
  const afterDot = advanceIntro(INTRO_START, stop, INTRO_PACE.letter * 2)
  assert.equal(afterDot.shown, 1)
  const passed = advanceIntro(INTRO_START, stop, INTRO_PACE.letter * (2 + INTRO_PACE.sentenceStop))
  assert.equal(passed.shown, 2)
})

test('narration speed: Space held is 2×, released is 1× again', () => {
  const slow = runToEnd(false)
  const fast = runToEnd(true)
  assert.ok(Math.abs(fast * FAST_SPEED - slow) <= 32, `${fast} × 2 ≈ ${slow}`)
  // Held for a moment only: twice as far in that moment, then the usual pace.
  const held = advanceIntro(INTRO_START, intro, INTRO_PACE.letter, { fast: true })
  assert.equal(held.shown, 2)
  const released = advanceIntro(held, intro, INTRO_PACE.letter, { fast: false })
  assert.equal(released.shown, 3)
})

test('narration under reduced motion: each paragraph whole, then its reading time', () => {
  const state = advanceIntro(INTRO_START, intro, 1, { reduced: true })
  assert.deepEqual([state.paragraph, state.shown, state.phase], [0, 4, 'gap'])
  const next = advanceIntro(state, intro, readingTime('가나다라'), { reduced: true })
  assert.deepEqual([next.paragraph, next.shown], [1, 2])
  assert.equal(runToEnd(false, { reduced: true, frame: 10 }), introDuration(intro, true))
  assert.equal(introDuration(intro, true), readingTime('가나다라') + readingTime('마바') + INTRO_PACE.hold)
})

test('Space counts only outside a text field', () => {
  assert.equal(introKeyCounts(null), true)
  assert.equal(introKeyCounts({ tagName: 'DIV', isContentEditable: false } as unknown as EventTarget), true)
  for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) assert.equal(introKeyCounts({ tagName } as unknown as EventTarget), false)
  assert.equal(introKeyCounts({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget), false)
})
